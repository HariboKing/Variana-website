<?php
declare(strict_types=1);
if (!defined('VARIANA_BOOT')) { http_response_code(404); exit; }

function bootstrap_state(callable $fn): mixed {
    $path=__DIR__.'/private/bootstrap.php';
    $fp=fopen($path,'c+'); if(!$fp || !flock($fp,LOCK_EX)) throw new RuntimeException('bootstrap_unavailable');
    try {
        $raw=stream_get_contents($fp); $prefix="<?php exit; ?>\n";
        $state=$raw?json_decode(substr($raw,strlen($prefix)),true,512,JSON_THROW_ON_ERROR):['secret'=>bin2hex(random_bytes(32)),'sent'=>0,'window'=>time(),'attempts'=>0,'hash'=>null,'browser'=>null,'expires'=>0];
        $result=$fn($state);
        rewind($fp); ftruncate($fp,0); fwrite($fp,$prefix.json_encode($state,JSON_THROW_ON_ERROR)); fflush($fp); chmod($path,0600);
        return $result;
    } finally { flock($fp,LOCK_UN); fclose($fp); }
}
function install_page(array $release,bool $testing): void {
    global $error;
    $action=post_value('action');
    if($_SERVER['REQUEST_METHOD']==='POST' && $action==='setup_send') {
        $ok=bootstrap_state(function(&$state) use($release) {
            if($state['window']<time()-3600) { $state['window']=time(); $state['sent']=0; }
            if($state['sent']>=3) return false;
            $state['sent']++; $code=(string)random_int(10000000,99999999);
            $state['hash']=hash_hmac('sha256',$code,$state['secret']); $state['browser']=hash('sha256',$_SESSION['browser']); $state['expires']=time()+600; $state['attempts']=0;
            $headers=['From'=>'Variana <'.$release['mail_from'].'>','Content-Type'=>'text/plain; charset=UTF-8'];
            return @mail($release['owner_email'],'Variana - beveiligde inrichting',"Je code voor de eerste inrichting van Variana is:\n\n$code\n\nTien minuten geldig. Deze code is uitsluitend voor de beheerder.\n\nVariana",$headers,'-f'.$release['mail_from']);
        });
        if(!$ok) throw new UserError('De inrichtingsmail kon niet worden verstuurd of het maximum is bereikt. Probeer het over een uur opnieuw.');
        flash('De inrichtingscode is verstuurd naar '.$release['owner_email'].'.'); go('inrichten');
    }
    if($_SERVER['REQUEST_METHOD']==='POST' && $action==='setup_verify') {
        $ok=bootstrap_state(function(&$state) {
            if($state['expires']<time() || $state['attempts']>=5 || $state['browser']!==hash('sha256',$_SESSION['browser']) || !$state['hash']) return false;
            $state['attempts']++;
            if(!hash_equals($state['hash'],hash_hmac('sha256',trim(post_value('setup_code')),$state['secret']))) return false;
            $state['hash']=null; return true;
        });
        if(!$ok) throw new UserError('Deze inrichtingscode is ongeldig of verlopen.');
        session_regenerate_id(true); $_SESSION['setup_authorized_until']=time()+1800; go('inrichten');
    }
    if($_SERVER['REQUEST_METHOD']==='POST' && $action==='setup_save') {
        if((int)($_SESSION['setup_authorized_until']??0)<time()) throw new UserError('Bevestig eerst de code uit je e-mail.');
        foreach(['pdo_mysql','curl','openssl'] as $extension) if(!extension_loaded($extension)) throw new UserError('De server mist de benodigde PHP-uitbreiding: '.$extension);
        $dbHost=trim(post_value('db_host')); $dbName=trim(post_value('db_name')); $dbUser=trim(post_value('db_user'));
        if(!preg_match('/^(rdbms\.strato\.de|[a-zA-Z0-9.-]+\.strato\.de)$/D',$dbHost) || !preg_match('/^dbs[0-9]+$/D',$dbName) || !preg_match('/^dbu[0-9]+$/D',$dbUser)) throw new UserError('Controleer de databasegegevens uit Strato.');
        $apiKey=trim(post_value('api_key'));
        if(!$apiKey || preg_match('/[^\x21-\x7e]/',$apiKey) || str_contains($apiKey,'...')) throw new UserError('Vul de volledige Claude API-sleutel in.');
        $config=$release+['dsn'=>"mysql:host=$dbHost;dbname=$dbName;charset=utf8mb4",'db_user'=>$dbUser,'db_password'=>post_value('db_password'),'app_secret'=>bin2hex(random_bytes(32)),
            'agent_id'=>'agent_015htfm3CssfGBoqBjmYtA5J','agent_version'=>8,'environment_id'=>'env_01QH9WHg6xpZEaqVaWR1PRWU','vault_ids'=>['vlt_011Chr7o3bG2EgHR9LsGv94M'],'api_key'=>$apiKey,'live'=>false];
        $lock=fopen(__DIR__.'/private/install-lock.php','c+');
        if(!$lock || !flock($lock,LOCK_EX)) throw new RuntimeException('install_locked');
        try {
            if(is_file(__DIR__.'/private/config.php')) throw new UserError('De toepassing is al ingericht.');
            try { $db=new PDO($config['dsn'],$dbUser,$config['db_password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_TIMEOUT=>8]); }
            catch(Throwable) { throw new UserError('De databaseverbinding lukt niet. Controleer de gegevens en het databasewachtwoord.'); }
            $portal=new Portal($db,$config);
            if(!$portal->checkConnection()) throw new UserError('Claude accepteert de sleutel of agentversie niet. Controleer de sleutel; er is geen casus gestart.');
            require __DIR__.'/schema.php'; install_schema($db); save_config($config);
            $user=$portal->one('SELECT id FROM vp_users WHERE email=?',[$release['owner_email']]);
            $_SESSION['user_id']=$user['id']; $_SESSION['signed_in_at']=time(); unset($_SESSION['setup_authorized_until']);
        } finally { flock($lock,LOCK_UN); fclose($lock); }
        flash('Inrichting afgerond. De verbinding met Claude is bevestigd. Je kunt casusstarts bij Instellingen inschakelen.'); go('instellingen');
    }
    page_head(null,'Eerste inrichting');
    echo '<main class="single"><section class="panel"><div class="panel-header"><h1>Eerste inrichting</h1><p>Alleen voor de Variana-beheerder</p></div><div class="panel-body">';
    messages($error);
    if((int)($_SESSION['setup_authorized_until']??0)>=time()) {
        echo '<p>Vul de gegevens van de aparte Variana-database en de bestaande Claude-koppeling in. De sleutel en het wachtwoord worden uitsluitend op deze server opgeslagen.</p><form method="post">'.csrf_field().'<input type="hidden" name="action" value="setup_save">';
        input_field('db_host','Databaseserver','rdbms.strato.de',true,120);
        input_field('db_name','Databasenaam','',true,60); input_field('db_user','Databasegebruiker','',true,60);
        echo '<label for="db_password">Databasewachtwoord</label><input id="db_password" name="db_password" type="password" required autocomplete="new-password">';
        echo '<label for="api_key">Claude API-sleutel</label><input id="api_key" name="api_key" type="password" required autocomplete="new-password">';
        echo '<p>Agentversie 8. Live casusstarts staan na installatie nog uit.</p><button>Veilig opslaan en verbinding controleren</button></form>';
    } else {
        echo '<p>Bevestig toegang tot '.h($release['owner_email']).' om deze toepassing eenmalig in te richten.</p><form method="post">'.csrf_field().'<input type="hidden" name="action" value="setup_send"><button>Stuur mij een inrichtingscode</button></form>';
        echo '<form method="post">'.csrf_field().'<input type="hidden" name="action" value="setup_verify">';
        input_field('setup_code','Code uit de e-mail','',true,8,'text','one-time-code'); echo '<button>Code bevestigen</button></form>';
    }
    echo '</div></section></main>'; page_foot();
}
