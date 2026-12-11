<?php
declare(strict_types=1);
define('VARIANA_BOOT',true);
require dirname(__DIR__).'/lib.php';
require dirname(__DIR__).'/schema.php';
require dirname(__DIR__).'/view.php';
ob_start();
$passed=0;
function eq(mixed $actual,mixed $expected): void { if($actual!==$expected) throw new RuntimeException('Assertion failed: '.var_export($actual,true).' !== '.var_export($expected,true)); }
function fail_with(callable $fn,string $class=UserError::class): void { try { $fn(); } catch(Throwable $e) { if($e instanceof $class) return; throw $e; } throw new RuntimeException('Expected exception: '.$class); }
function check(string $label,callable $fn): void { global $passed; $fn(); $passed++; echo "PASS $label\n"; }
function fixture(?callable $upstream=null): array {
    $db=new PDO('sqlite::memory:'); $db->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION); install_schema($db);
    $mail=[]; $calls=[];
    $p=new Portal($db,['app_secret'=>str_repeat('a',64),'origin'=>'https://casus.variana.nl','mail_from'=>'randy@variana.nl','agent_id'=>'agent_variana','agent_version'=>8,'environment_id'=>'env_variana','vault_ids'=>['vlt_drive'],'live'=>true],
        function($to,$subject,$body)use(&$mail){$mail[]=[$to,$subject,$body];return true;},
        function($method,$path,$body)use(&$calls,$upstream){$calls[]=[$method,$path,$body];return $upstream?$upstream($method,$path,$body):['status'=>201,'data'=>['id'=>'sesn_test123'],'request_id'=>'req_provider'];});
    return [$p,$p->one('SELECT * FROM vp_users WHERE role=?',['admin']),$p->one('SELECT * FROM vp_users WHERE role=?',['seller']),&$mail,&$calls];
}
function intake(): array {return ['customer_name'=>'Klant','customer_email'=>'klant@example.com','organisation'=>'Organisatie','title'=>"  Exacte titel  ",'description'=>"  Originele vraag\r\nmet accenten: é en emoji 🌱\n "];}
function ready(Portal $p,array $seller,string $claim='browser-a'): array {$v=$p->issue($seller,uid('iss'));$p->claim($v['code'],$claim,uid('ip'));return $v;}

check('codes are random, normalized and hashed; ciphertext is authenticated',function(){
    [$p,$admin,$seller]=fixture(); $codes=[];
    for($i=0;$i<30;$i++){ $v=$p->issue($seller,uid('iss'));eq(strlen(normalized_code($v['code'])),24); $codes[]=$v['code']; }
    eq(count(array_unique($codes)),30);
    $row=$p->one('SELECT * FROM vp_vouchers LIMIT 1'); eq(str_contains($row['code_cipher'],$codes[0]),false);eq(strlen($row['code_hash']),64);
    fail_with(fn()=>normalized_code('1234'));
    eq(normalized_code(strtolower($codes[0])),normalized_code($codes[0]));
});
check('a double click on issuance returns the same code and fixes seller attribution',function(){
    [$p,$admin,$seller]=fixture();$id=uid('iss');$a=$p->issue($seller,$id);$b=$p->issue($seller,$id);eq($a['id'],$b['id']);eq($a['code'],$b['code']);eq((int)$p->query('SELECT COUNT(*) FROM vp_vouchers')->fetchColumn(),1);
    fail_with(fn()=>$p->issue($admin,$id));
});
check('seller can only retrieve and send their own code; sending is not a sale',function(){
    [$p,$admin,$seller]=fixture();$v=$p->issue($admin,uid('iss'));fail_with(fn()=>$p->voucherForSeller($seller,$v['id']));fail_with(fn()=>$p->sendVoucher($seller,$v['id'],'klant@example.com'));
    $p->sendVoucher($admin,$v['id'],'klant@example.com');$p->sendVoucher($admin,$v['id'],'klant@example.com');
    eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),0);eq((int)$p->query('SELECT COUNT(*) FROM vp_vouchers')->fetchColumn(),1);
});
check('unlocking binds one browser; refresh works and another browser is blocked',function(){
    [$p,$admin,$seller]=fixture();$v=ready($p,$seller);$p->claim($v['code'],'browser-a',uid('ip'));fail_with(fn()=>$p->claim($v['code'],'browser-b',uid('ip')));eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),0);
    eq($p->claimedVoucher($v['id'],'browser-b'),null);
});
check('expired unused browser reservations can be claimed without making a sale',function(){
    [$p,$admin,$seller]=fixture();$v=ready($p,$seller);$p->query('UPDATE vp_vouchers SET claim_until=? WHERE id=?',[time()-1,$v['id']]);$p->claim($v['code'],'browser-b',uid('ip'));eq($p->claimedVoucher($v['id'],'browser-a'),null);eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),0);
});
check('one confirmed pinned session creates one sale and preserves original input',function(){
    $captured=[];[$p,$admin,$seller]=fixture(function($m,$path,$body)use(&$captured){$captured[]=[$m,$path,$body];return ['status'=>201,'data'=>['id'=>'sesn_one'],'request_id'=>'req_safe'];});
    $v=ready($p,$seller);$id=uid('req');$input=intake();$c=$p->submit($v['id'],'browser-a',$id,$input);$again=$p->submit($v['id'],'browser-a',$id,$input);
    eq($c['state'],'started');eq($again['id'],$c['id']);eq(count($captured),1);eq($captured[0][0],'POST');eq($captured[0][1],'/v1/sessions');eq($captured[0][2]['agent']['version'],8);eq($captured[0][2]['title'],$input['title']);eq($captured[0][2]['initial_events'][0]['content'][0]['text'],$input['description']);eq($captured[0][2]['metadata']['portal_request_id'],$c['id']);
    eq($p->one('SELECT seller_id FROM vp_sales')['seller_id'],$seller['id']);eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),1);eq($p->one('SELECT code_cipher FROM vp_vouchers')['code_cipher'],null);
    fail_with(fn()=>$p->submit($v['id'],'browser-a',uid('req'),$input));
    $p->markStarted($c['id'],'sesn_one','req_safe');eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),1);
});
check('changed payload, other browser and spoofed seller cannot create another session',function(){
    $count=0;[$p,$admin,$seller]=fixture(function()use(&$count){$count++;return ['status'=>201,'data'=>['id'=>'sesn_fixed'],'request_id'=>null];});
    $v=ready($p,$seller);$id=uid('req');$input=intake()+['seller_id'=>$admin['id']];$c=$p->submit($v['id'],'browser-a',$id,$input);
    $input['description'].='changed';fail_with(fn()=>$p->submit($v['id'],'browser-a',$id,$input));fail_with(fn()=>$p->submit($v['id'],'browser-b',$id,intake()));eq($count,1);eq($c['seller_id'],$seller['id']);
});
check('network loss, redirects, provider errors and invalid success never retry or count a sale',function(){
    foreach([0,302,307,500,502,200] as $status) {
        $count=0;[$p,$admin,$seller]=fixture(function()use($status,&$count){$count++;return ['status'=>$status,'data'=>['error'=>'PRIVATE'],'request_id'=>null];});
        $v=ready($p,$seller);$id=uid('req');$c=$p->submit($v['id'],'browser-a',$id,intake());eq($c['state'],'uncertain');$p->submit($v['id'],'browser-a',$id,intake());eq($count,1);eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),0);fail_with(fn()=>$p->releaseRejected($admin,$v['id']));
    }
});
check('definite API rejection is persisted and replayed; admin can release its code',function(){
    $count=0;[$p,$admin,$seller]=fixture(function()use(&$count){$count++;return ['status'=>401,'data'=>null,'request_id'=>'req_rejected'];});
    $v=ready($p,$seller);$id=uid('req');$c=$p->submit($v['id'],'browser-a',$id,intake());eq($c['state'],'rejected');$p->submit($v['id'],'browser-a',$id,intake());eq($count,1);$p->releaseRejected($admin,$v['id']);eq($p->one('SELECT state FROM vp_vouchers')['state'],'available');eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),0);
});
check('database failure after upstream success cannot report started and cannot retry',function(){
    $count=0;[$p,$admin,$seller]=fixture(function()use(&$count){$count++;return ['status'=>201,'data'=>['id'=>'sesn_unsaved'],'request_id'=>null];});
    $v=ready($p,$seller);$id=uid('req');$p->db->exec("CREATE TRIGGER fail_sale BEFORE INSERT ON vp_sales BEGIN SELECT RAISE(FAIL,'simulated database failure'); END");
    fail_with(fn()=>$p->submit($v['id'],'browser-a',$id,intake()),PDOException::class);
    eq($p->one('SELECT state FROM vp_cases')['state'],'submitting');eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),0);$p->submit($v['id'],'browser-a',$id,intake());eq($count,1);
});
check('a crashed pending reservation remains blocked on a new request ID',function(){
    [$p,$admin,$seller]=fixture(function(){throw new RuntimeException('simulated crash');});$v=ready($p,$seller);$id=uid('req');fail_with(fn()=>$p->submit($v['id'],'browser-a',$id,intake()),RuntimeException::class);$p->submit($v['id'],'browser-a',$id,intake());fail_with(fn()=>$p->submit($v['id'],'browser-a',uid('req'),intake()));eq((int)$p->query('SELECT COUNT(*) FROM vp_cases')->fetchColumn(),1);
});
check('disabled starts and invalid input never reserve or consume a code',function(){
    [$p,$admin,$seller]=fixture();$v=ready($p,$seller);$p->config['live']=false;fail_with(fn()=>$p->submit($v['id'],'browser-a',uid('req'),intake()));eq((int)$p->query('SELECT COUNT(*) FROM vp_cases')->fetchColumn(),0);eq($p->one('SELECT state FROM vp_vouchers')['state'],'claimed');
    $p->config['live']=true;foreach(['title'=>'','description'=>str_repeat('x',50001),'customer_email'=>"bad\r\n@example.com"] as $key=>$value){$input=intake();$input[$key]=$value;fail_with(fn()=>$p->submit($v['id'],'browser-a',uid('req'),$input));}
});
check('OTP is browser-bound, single-use, expires and limits wrong guesses',function(){
    $mail=[];[$p,$admin,$seller]=fixture();$db=$p->db;
    $p=new Portal($db,$p->config,function($to,$subject,$body)use(&$mail){$mail[]=$body;return true;});
    $id=$p->requestLogin($seller['email'],'seller-browser',uid('ip'));preg_match('/\b[0-9]{8}\b/',$mail[0],$m);$code=$m[0];
    fail_with(fn()=>$p->verifyLogin($id,$code,'other-browser'));eq($p->verifyLogin($id,$code,'seller-browser')['id'],$seller['id']);fail_with(fn()=>$p->verifyLogin($id,$code,'seller-browser'));
    $id=$p->requestLogin($admin['email'],'admin-browser',uid('ip'));for($i=0;$i<5;$i++)fail_with(fn()=>$p->verifyLogin($id,'wrong','admin-browser'));
    preg_match('/\b[0-9]{8}\b/',$mail[1],$m);fail_with(fn()=>$p->verifyLogin($id,$m[0],'admin-browser'));
    $id=$p->requestLogin($admin['email'],'admin-browser',uid('ip'));$p->query('UPDATE vp_login_codes SET expires_at=? WHERE id=?',[time()-1,$id]);preg_match('/\b[0-9]{8}\b/',$mail[2],$m);fail_with(fn()=>$p->verifyLogin($id,$m[0],'admin-browser'));
});
check('unknown and disabled users get no mail; revoked seller sessions lose access',function(){
    [$p,$admin,$seller]=fixture();eq($p->requestLogin('unknown@example.com','browser',uid('ip')),null);$p->setSellerActive($admin,$seller['id'],false);eq($p->user($seller['id']),null);eq($p->requestLogin($seller['email'],'browser',uid('ip')),null);
});
check('only admin can add sellers, inspect reconciliation or revoke codes',function(){
    [$p,$admin,$seller]=fixture();fail_with(fn()=>$p->saveSeller($seller,'extern@example.com','Extern'));fail_with(fn()=>$p->revoke($seller,'none'));fail_with(fn()=>$p->reconcile($seller,'none','sesn_any'));
    $p->saveSeller($admin,'extern@example.com','Extern');$p->saveSeller($admin,'extern@example.com','Extern 2');eq((int)$p->query('SELECT COUNT(*) FROM vp_users')->fetchColumn(),3);
    $v=$p->issue($seller,uid('iss'));$p->revoke($admin,$v['id']);fail_with(fn()=>$p->claim($v['code'],'browser',uid('ip')));
    $p->setSellerActive($admin,$admin['id'],false);eq($p->user($admin['id'])['role'],'admin');
});
check('reconciliation reads an existing session, checks metadata and records a sale once',function(){
    $ref=null;$requests=[];[$p,$admin,$seller]=fixture(function($method,$path,$body)use(&$ref,&$requests){$requests[]=[$method,$path];if($method==='POST'){$ref=$body['metadata']['portal_request_id'];return ['status'=>0,'data'=>null,'request_id'=>null];}return ['status'=>200,'data'=>['id'=>'sesn_recovered','metadata'=>['portal_request_id'=>$ref]],'request_id'=>'req_read'];});
    $v=ready($p,$seller);$c=$p->submit($v['id'],'browser-a',uid('req'),intake());$p->reconcile($admin,$c['id'],'sesn_recovered');$p->reconcile($admin,$c['id'],'sesn_recovered');eq((int)$p->query('SELECT COUNT(*) FROM vp_sales')->fetchColumn(),1);eq(count(array_filter($requests,fn($r)=>$r[0]==='POST')),1);
});
check('HTML escapes client content; seller routes do not show customer registers',function(){
    eq(h('<script>'), '&lt;script&gt;');eq(h('"'), '&quot;');
    [$p,$admin,$seller]=fixture();$v=ready($p,$seller);$input=intake();$input['description']='<script>PRIVATE QUESTION</script>';$c=$p->submit($v['id'],'browser-a',uid('req'),$input);
    $_SESSION=['csrf'=>'test','claim'=>'other','issue_id'=>uid('iss')];
    ob_start();render_page($p,$seller,'beheer',null);$html=ob_get_clean();eq(str_contains($html,'Casusregister'),false);eq(str_contains($html,'klant@example.com'),false);eq(str_contains($html,'PRIVATE QUESTION'),false);
    $_GET=['id'=>$c['id']];ob_start();render_page($p,$admin,'casus',null);$html=ob_get_clean();eq(str_contains($html,'&lt;script&gt;PRIVATE QUESTION&lt;/script&gt;'),true);eq(str_contains($html,'<script>PRIVATE QUESTION'),false);
});
echo "\n$passed checks passed. No live session or customer email was sent.\n";
ob_end_flush();
