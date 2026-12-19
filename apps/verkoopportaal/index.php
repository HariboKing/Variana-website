<?php
declare(strict_types=1);
define('VARIANA_BOOT',true);
ini_set('display_errors','0');
require __DIR__.'/lib.php';
require __DIR__.'/view.php';
$release=require __DIR__.'/release.php';
$GLOBALS['portal_base']=rtrim($release['base_path']??'','/').'/';
$testing=PHP_SAPI==='cli-server' && getenv('VARIANA_TESTING')==='1';
if($testing) $release['origin']='http://127.0.0.1:8898';
$origin=$release['origin'];
$host=parse_url($origin,PHP_URL_HOST).(parse_url($origin,PHP_URL_PORT)?':'.parse_url($origin,PHP_URL_PORT):'');
if(($_SERVER['HTTP_HOST']??'')!==$host || (!$testing && ($_SERVER['HTTPS']??'')!=='on')) {
    http_response_code(421); exit('Open deze toepassing via het ingestelde beveiligde Variana-adres.');
}
header('Content-Type: text/html; charset=UTF-8');
header('Cache-Control: no-store'); header('Referrer-Policy: no-referrer');
header('X-Content-Type-Options: nosniff'); header('X-Frame-Options: DENY');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'");
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
if(!$testing) header('Strict-Transport-Security: max-age=31536000');
ini_set('session.use_strict_mode','1'); ini_set('session.use_only_cookies','1');
ini_set('session.gc_maxlifetime','86400');
if(!is_dir(__DIR__.'/private/sessions') && !mkdir(__DIR__.'/private/sessions',0700,true)) throw new RuntimeException('session_storage_unavailable');
session_save_path(__DIR__.'/private/sessions');
session_name($testing?'variana_test':'__Host-variana');
session_set_cookie_params(['lifetime'=>86400,'path'=>'/','secure'=>!$testing,'httponly'=>true,'samesite'=>'Lax']);
session_start();
$_SESSION['csrf']??=bin2hex(random_bytes(32));
$_SESSION['browser']??=bin2hex(random_bytes(32));
$_SESSION['claim']??=bin2hex(random_bytes(32));
function go(string $route=''): never { header('Location: '.app_path().($route!==''?'?r='.rawurlencode($route):''),true,303); exit; }
function flash(string $message): void { $_SESSION['flash']=$message; }
function post_value(string $key): string { return is_string($_POST[$key]??null)?$_POST[$key]:''; }
$route=is_string($_GET['r']??null)?$_GET['r']:'';
$error=null; $actor=null; $portal=null;
try {
    if($_SERVER['REQUEST_METHOD']==='POST') {
        if((int)($_SERVER['CONTENT_LENGTH']??0)>260000) throw new UserError('De aanvraag is te groot.');
        if(($_SERVER['HTTP_ORIGIN']??'')!==$origin || !hash_equals($_SESSION['csrf'],post_value('csrf'))) { http_response_code(403); throw new UserError('Vernieuw de pagina en probeer opnieuw.'); }
    } elseif($_SERVER['REQUEST_METHOD']!=='GET') { http_response_code(405); header('Allow: GET, POST'); exit; }
    if(!is_file(__DIR__.'/private/config.php')) {
        require __DIR__.'/install.php';
        install_page($release,$testing);
        exit;
    }
    $config=require __DIR__.'/private/config.php';
    if($config['origin']!==$origin) throw new RuntimeException('origin_mismatch');
    $pdo=new PDO($config['dsn'],$config['db_user'],$config['db_password'],[PDO::ATTR_TIMEOUT=>8]);
    $portal=new Portal($pdo,$config);
    if((int)($_SESSION['signed_in_at']??0)>time()-28800) $actor=$portal->user($_SESSION['user_id']??null);
    if(!$actor) unset($_SESSION['user_id'],$_SESSION['signed_in_at']);
    if($_SERVER['REQUEST_METHOD']==='POST') {
        $action=post_value('action');
        if($action==='login_request') {
            $_SESSION['login_id']=$portal->requestLogin(post_value('email'),$_SESSION['browser'],$_SERVER['REMOTE_ADDR']??'')??uid('otp');
            flash('Als dit e-mailadres toegang heeft, ontvang je een inlogcode.'); go('inlogcode');
        }
        if($action==='login_verify') {
            $user=$portal->verifyLogin($_SESSION['login_id']??'',post_value('login_code'),$_SESSION['browser']);
            session_regenerate_id(true); $_SESSION['user_id']=$user['id']; $_SESSION['signed_in_at']=time(); $_SESSION['csrf']=bin2hex(random_bytes(32)); unset($_SESSION['login_id']); go('verkoop');
        }
        if($action==='unlock') {
            $v=$portal->claim(post_value('code'),$_SESSION['claim'],$_SERVER['REMOTE_ADDR']??'');
            if(($_SESSION['voucher_id']??null)!==$v['id']) unset($_SESSION['request_id'],$_SESSION['case_id'],$_SESSION['draft']);
            $_SESSION['voucher_id']=$v['id']; $_SESSION['request_id']??=uid('req'); go();
        }
        if($action==='submit_case') {
            ignore_user_abort(true);
            $case=$portal->submit($_SESSION['voucher_id']??'',$_SESSION['claim'],post_value('request_id'),$_POST);
            $_SESSION['case_id']=$case['id']; unset($_SESSION['draft']); go('ontvangst');
        }
        if($action==='logout') { unset($_SESSION['user_id'],$_SESSION['signed_in_at']); session_regenerate_id(true); flash('Je bent uitgelogd.'); go('inloggen'); }
        if(!$actor) { go('inloggen'); }
        if($action==='issue') {
            $portal->rate('issue:'.$actor['id'],100,86400);
            $v=$portal->issue($actor,post_value('issue_id')); $_SESSION['last_voucher']=$v['id']; unset($_SESSION['issue_id']); go('code');
        }
        if($action==='send_code') { $portal->sendVoucher($actor,post_value('voucher_id'),post_value('recipient')); flash('De e-mail met link en code is aangeboden voor verzending.'); go('code'); }
        $portal->requireAdmin($actor);
        if($action==='seller_save') { $portal->saveSeller($actor,post_value('email'),post_value('name')); flash('Verkoper opgeslagen.'); go('beheer'); }
        if($action==='seller_active') { $portal->setSellerActive($actor,post_value('user_id'),post_value('active')==='1'); flash('Toegang bijgewerkt.'); go('beheer'); }
        if($action==='revoke') { $portal->revoke($actor,post_value('voucher_id')); flash('De beschikbare code is ingetrokken.'); go('beheer'); }
        if($action==='release') { $portal->releaseRejected($actor,post_value('voucher_id')); flash('De code is weer beschikbaar.'); go('beheer'); }
        if($action==='reconcile') { $portal->reconcile($actor,post_value('case_id'),post_value('session_id')); flash('Sessie bevestigd en verkoop geregistreerd.'); go('beheer'); }
        if($action==='settings') {
            $version=post_value('agent_version');
            if(!preg_match('/^[1-9][0-9]{0,5}$/D',$version)) throw new UserError('Vul een geldig agentversienummer in.');
            $next=$config; $next['agent_version']=(int)$version;
            if(post_value('api_key')!=='') { $key=trim(post_value('api_key')); if(preg_match('/[^\x21-\x7e]/',$key)||str_contains($key,'...')) throw new UserError('Vul de volledige API-sleutel in.'); $next['api_key']=$key; }
            $next['live']=post_value('live')==='1';
            $probe=new Portal($pdo,$next);
            if(!$probe->checkConnection()) throw new UserError('De verbinding met deze agentversie kon niet worden bevestigd. De instellingen zijn niet gewijzigd.');
            save_config($next); $portal->audit($actor['id'],'settings_saved','agent_version_'.$version); flash('Instellingen opgeslagen; verbinding met Claude bevestigd.'); go('instellingen');
        }
        throw new UserError('Deze handeling is niet beschikbaar.');
    }
} catch(UserError $e) {
    $error=$e->getMessage();
    if(($_POST['action']??'')==='submit_case') $_SESSION['draft']=array_intersect_key($_POST,array_flip(['customer_name','customer_email','organisation','title','description']));
} catch(Throwable $e) {
    // No exception messages, input, codes, credentials or provider bodies in logs.
    $ref=uid('ERR'); error_log(json_encode(['reference'=>$ref,'outcome'=>'portal_error','time'=>gmdate('c')]));
    $error='De handeling kon niet worden afgerond. Neem contact op met Variana. Referentie: '.$ref;
    if(($_POST['action']??'')==='submit_case') $route='ontvangst';
}
render_page($portal,$actor,$route,$error);

function save_config(array $config): void {
    $file=__DIR__.'/private/config.php'; $temp=$file.'.new.php';
    if(file_put_contents($temp,"<?php\nreturn ".var_export($config,true).";\n",LOCK_EX)===false) throw new RuntimeException('config_write_failed');
    chmod($temp,0600);
    if(!rename($temp,$file)) throw new RuntimeException('config_save_failed');
    if(function_exists('opcache_invalidate')) opcache_invalidate($file,true);
}
