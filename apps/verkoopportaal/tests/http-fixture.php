<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli') {http_response_code(404);exit;}
define('VARIANA_BOOT',true);
require dirname(__DIR__).'/lib.php';require dirname(__DIR__).'/schema.php';
$root=$argv[1];
if(!is_dir($root.'/private/sessions')) mkdir($root.'/private/sessions',0700,true);
$db=new PDO('sqlite:'.$root.'/private/test.sqlite');$db->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);install_schema($db);
$config=['origin'=>'http://127.0.0.1:8898','base_path'=>'/casus','dsn'=>'sqlite:'.$root.'/private/test.sqlite','db_user'=>null,'db_password'=>null,'app_secret'=>str_repeat('b',64),'live'=>false,'agent_id'=>'agent_test','agent_version'=>8,'environment_id'=>'env_test','vault_ids'=>['vlt_test'],'api_key'=>'','mail_from'=>'randy@variana.nl'];
file_put_contents($root.'/private/config.php',"<?php return ".var_export($config,true).";\n");
$p=new Portal($db,$config);$seller=$p->one('SELECT * FROM vp_users WHERE role=?',['seller']);$v=$p->issue($seller,uid('iss'));
session_save_path($root.'/private/sessions');session_name('variana_test');session_id(bin2hex(random_bytes(16)));session_start();
$_SESSION=['csrf'=>str_repeat('c',64),'browser'=>'seeded-test-browser','claim'=>'seeded-test-claim','user_id'=>$seller['id'],'signed_in_at'=>time(),'issue_id'=>uid('iss')];
$result=['session'=>session_id(),'csrf'=>$_SESSION['csrf'],'issue_id'=>$_SESSION['issue_id'],'code'=>$v['code']];session_write_close();
echo json_encode($result,JSON_THROW_ON_ERROR);
