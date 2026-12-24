<?php
declare(strict_types=1);
if (!defined('VARIANA_BOOT')) { http_response_code(404); exit; }

final class UserError extends RuntimeException {}
function uid(string $prefix): string { return $prefix . '_' . bin2hex(random_bytes(16)); }
function text_len(string $s): int { return preg_match_all('/./us', $s); }
function email_address(string $s): string {
    $s = strtolower(trim($s));
    if (strlen($s) > 254 || !filter_var($s, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/', $s)) throw new UserError('Vul een geldig e-mailadres in.');
    return $s;
}
function bounded(string $s, int $max, string $label, bool $required = true): string {
    if (!preg_match('//u', $s) || str_contains($s,"\0") || ($required && trim($s) === '') || text_len($s) > $max) throw new UserError("Controleer $label (maximaal $max tekens).");
    return $s;
}
function voucher_code(): string {
    $alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    // Rejection sampling: no modulo bias, 24 independently random characters.
    $raw = ''; $n = strlen($alphabet);
    while (strlen($raw) < 24) { $b = ord(random_bytes(1)); if ($b < intdiv(256,$n)*$n) $raw .= $alphabet[$b % $n]; }
    return implode('-', str_split($raw,6));
}
function normalized_code(string $s): string {
    $s = strtoupper(str_replace(['-', ' '], '', trim($s)));
    if (!preg_match('/^[2-9A-HJ-NP-Z]{24}$/D', $s)) throw new UserError('Deze toegangscode is niet geldig. Controleer de code uit de e-mail.');
    return $s;
}

final class Portal {
    public function __construct(public PDO $db, public array $config, private $mailTransport = null, private $claudeTransport = null) {
        $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        if ($db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') $db->setAttribute(PDO::ATTR_EMULATE_PREPARES, false);
    }
    public function query(string $sql, array $args = []): PDOStatement { $q=$this->db->prepare($sql); $q->execute($args); return $q; }
    public function one(string $sql, array $args=[]): ?array { return $this->query($sql,$args)->fetch() ?: null; }
    private function lock(): string { return $this->db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? ' FOR UPDATE' : ''; }
    public function transaction(callable $fn): mixed {
        $this->db->beginTransaction();
        try { $result=$fn(); $this->db->commit(); return $result; } catch (Throwable $e) { if($this->db->inTransaction()) $this->db->rollBack(); throw $e; }
    }
    public function hash(string $kind, string $value): string { return hash_hmac('sha256', $kind . ':' . $value, $this->config['app_secret']); }
    public function publicUrl(): string { return $this->config['origin'].rtrim($this->config['base_path']??'','/').'/'; }
    public function encrypt(string $value): string {
        $iv=random_bytes(12); $tag=''; $cipher=openssl_encrypt($value,'aes-256-gcm',hash('sha256',$this->config['app_secret'],true),OPENSSL_RAW_DATA,$iv,$tag);
        if ($cipher === false) throw new RuntimeException('encryption_failed');
        return base64_encode($iv.$tag.$cipher);
    }
    private function decrypt(string $value): string {
        $raw=base64_decode($value,true);
        if ($raw===false || strlen($raw)<29) throw new RuntimeException('invalid_cipher');
        $out=openssl_decrypt(substr($raw,28),'aes-256-gcm',hash('sha256',$this->config['app_secret'],true),OPENSSL_RAW_DATA,substr($raw,0,12),substr($raw,12,16));
        if ($out===false) throw new RuntimeException('invalid_cipher'); return $out;
    }
    public function audit(string $actor,string $action,string $target): void {
        $this->query('INSERT INTO vp_audit (id,actor_id,action,target_id,created_at) VALUES (?,?,?,?,?)',[uid('aud'),$actor,$action,$target,time()]);
    }
    public function rate(string $bucket,int $limit,int $window): void {
        $id=$this->hash('rate',intdiv(time(),$window).':'.$bucket);
        $this->transaction(function() use($id,$limit,$window) {
            try { $this->query('INSERT INTO vp_rate_limits (id,hits,expires_at) VALUES (?,0,?)',[$id,time()+$window]); }
            catch(PDOException $e) { if(!in_array((string)$e->getCode(),['23000','23505'])) throw $e; }
            $q=$this->query('UPDATE vp_rate_limits SET hits=hits+1 WHERE id=? AND hits<?',[$id,$limit]);
            if($q->rowCount()!==1) throw new UserError('Er zijn te veel pogingen gedaan. Probeer het later opnieuw.');
        });
    }
    public function user(?string $id): ?array { return $id ? $this->one('SELECT id,email,name,role FROM vp_users WHERE id=? AND active=1',[$id]) : null; }
    public function requireAdmin(array $actor): void { if($actor['role']!=='admin') throw new UserError('Je hebt geen toegang tot deze functie.'); }
    public function sendMail(string $to,string $subject,string $body): bool {
        email_address($to);
        if($this->mailTransport) return (bool)($this->mailTransport)($to,$subject,$body);
        $from=email_address($this->config['mail_from']);
        $headers=['From'=>'Variana <'.$from.'>','MIME-Version'=>'1.0','Content-Type'=>'text/plain; charset=UTF-8'];
        return @mail($to,'=?UTF-8?B?'.base64_encode($subject).'?=',$body,$headers,'-f'.$from);
    }
    public function requestLogin(string $email,string $browser,string $ip): ?string {
        $email=email_address($email);
        $this->rate('login-ip:'.$ip,12,900); $this->rate('login-email:'.$email,3,900);
        $user=$this->one('SELECT id FROM vp_users WHERE email=? AND active=1',[$email]);
        if(!$user) return null;
        $code=(string)random_int(10000000,99999999); $id=uid('otp');
        $this->query('INSERT INTO vp_login_codes (id,user_id,code_hash,browser_hash,attempts,expires_at) VALUES (?,?,?,?,0,?)',[$id,$user['id'],$this->hash('otp',$id.':'.$code),$this->hash('browser',$browser),time()+600]);
        if(!$this->sendMail($email,'Je Variana-inlogcode',"Je inlogcode voor het Variana-verkoopdashboard is:\n\n$code\n\nDeze code is tien minuten geldig. Heb je niet geprobeerd in te loggen? Dan kun je dit bericht negeren.\n\nVariana")) {
            $this->query('UPDATE vp_login_codes SET consumed_at=? WHERE id=?',[time(),$id]);
            throw new UserError('De inlogmail kon niet worden aangeboden. Probeer het later opnieuw.');
        }
        return $id;
    }
    public function verifyLogin(string $id,string $code,string $browser): array {
        $result=$this->transaction(function() use($id,$code,$browser) {
            $row=$this->one('SELECT * FROM vp_login_codes WHERE id=?'.$this->lock(),[$id]);
            if(!$row || $row['consumed_at']!==null || (int)$row['expires_at']<time() || (int)$row['attempts']>=5 || !hash_equals($row['browser_hash'],$this->hash('browser',$browser))) return null;
            $this->query('UPDATE vp_login_codes SET attempts=attempts+1 WHERE id=?',[$id]);
            if(!hash_equals($row['code_hash'],$this->hash('otp',$id.':'.trim($code)))) return null;
            $this->query('UPDATE vp_login_codes SET consumed_at=? WHERE id=?',[time(),$id]);
            return $this->user($row['user_id']);
        });
        if(!$result) throw new UserError('Deze inlogcode is ongeldig of verlopen.'); return $result;
    }
    public function issue(array $actor,string $issueId): array {
        if(!preg_match('/^iss_[a-f0-9]{32}$/D',$issueId)) throw new UserError('Vernieuw het formulier en probeer opnieuw.');
        return $this->transaction(function() use($actor,$issueId) {
            // Serialize issuance per seller, including simultaneous double submissions.
            if(!$this->one('SELECT id FROM vp_users WHERE id=? AND active=1'.$this->lock(),[$actor['id']])) throw new UserError('Je account is niet actief.');
            $old=$this->one('SELECT id,seller_id FROM vp_vouchers WHERE issue_id=?',[$issueId]);
            if($old) { if($old['seller_id']!==$actor['id']) throw new UserError('Deze aanvraag is niet beschikbaar.'); return $this->voucherForSeller($actor,$old['id']); }
            $code=voucher_code(); $id=uid('vch');
            $this->query('INSERT INTO vp_vouchers (id,seller_id,issue_id,code_hash,code_cipher,state,created_at) VALUES (?,?,?,?,?,?,?)',[$id,$actor['id'],$issueId,$this->hash('voucher',normalized_code($code)),$this->encrypt($code),'available',time()]);
            $this->audit($actor['id'],'code_created',$id);
            return $this->voucherForSeller($actor,$id);
        });
    }
    public function voucherForSeller(array $actor,string $id): array {
        $v=$this->one('SELECT * FROM vp_vouchers WHERE id=?',[$id]);
        if(!$v || ($v['seller_id']!==$actor['id'] && $actor['role']!=='admin')) throw new UserError('Deze code is niet beschikbaar.');
        $v['code']=$v['code_cipher'] ? $this->decrypt($v['code_cipher']) : null;
        unset($v['code_hash'],$v['code_cipher'],$v['claim_hash']); return $v;
    }
    public function sendVoucher(array $actor,string $id,string $recipient): void {
        $recipient=email_address($recipient);
        $this->rate('voucher-mail:'.$actor['id'],20,3600);
        $v=$this->voucherForSeller($actor,$id);
        if(!in_array($v['state'],['available','claimed'],true) || !$v['code']) throw new UserError('Deze code kan niet meer worden verstuurd.');
        // Same code on a manual resend; sending never creates or counts a sale.
        $ok=$this->sendMail($recipient,'Jouw toegang tot Variana',"Je kunt jouw Variana-casus starten via:\n".$this->publicUrl()."\n\nJouw persoonlijke toegangscode:\n".$v['code']."\n\nDeze code geeft recht op één casus. Voer de code in, vul je vraag in en kies Start casus. Je krijgt op de pagina een bevestiging wanneer de verwerking is gestart.\n\nVariana");
        $this->query('UPDATE vp_vouchers SET recipient_email=?,mail_status=? WHERE id=?',[$recipient,$ok?'accepted':'failed',$id]);
        $this->audit($actor['id'],$ok?'code_mail_accepted':'code_mail_failed',$id);
        if(!$ok) throw new UserError('De e-mail kon niet worden aangeboden. Dezelfde code blijft beschikbaar.');
    }
    public function claim(string $code,string $claim,string $ip): array {
        $this->rate('unlock:'.$ip,10,900); $hash=$this->hash('voucher',normalized_code($code)); $claimHash=$this->hash('claim',$claim);
        return $this->transaction(function() use($hash,$claimHash) {
            $v=$this->one('SELECT * FROM vp_vouchers WHERE code_hash=?'.$this->lock(),[$hash]);
            if(!$v || $v['state']==='revoked') throw new UserError('Deze toegangscode is niet beschikbaar.');
            if(in_array($v['state'],['submitting','started','uncertain','rejected'],true)) {
                if($v['claim_hash'] && hash_equals($v['claim_hash'],$claimHash)) return $v;
                throw new UserError('Deze code is al in gebruik. Neem bij vragen contact op met Variana.');
            }
            if($v['state']==='claimed' && (int)$v['claim_until']>time() && !hash_equals($v['claim_hash'],$claimHash)) throw new UserError('Deze code is al geopend in een andere browser. Neem contact op met Variana als je wilt wisselen.');
            $this->query('UPDATE vp_vouchers SET state=?,claim_hash=?,claim_until=? WHERE id=?',['claimed',$claimHash,time()+86400,$v['id']]);
            $v['state']='claimed'; $v['claim_hash']=$claimHash; return $v;
        });
    }
    public function claimedVoucher(string $id,string $claim): ?array {
        $v=$this->one('SELECT id,state,claim_hash,claim_until,case_id FROM vp_vouchers WHERE id=?',[$id]);
        if(!$v || !$v['claim_hash'] || !hash_equals($v['claim_hash'],$this->hash('claim',$claim))) return null;
        if($v['state']==='claimed' && (int)$v['claim_until']<time()) return null;
        return $v;
    }
    public function caseForClaim(string $id,string $claim): ?array {
        $case=$this->one('SELECT id,state,session_id,created_at FROM vp_cases WHERE id=? AND claim_hash=?',[$id,$this->hash('claim',$claim)]);
        return $case;
    }
    public function validateInput(array $input): array {
        $out=[];
        foreach(['customer_name'=>[120,'je naam',true],'organisation'=>[200,'de organisatie',false],'title'=>[200,'de casustitel',true],'description'=>[50000,'de casusomschrijving',true]] as $key=>[$max,$label,$required]) $out[$key]=bounded((string)($input[$key]??''),$max,$label,$required);
        $out['customer_email']=email_address((string)($input['customer_email']??'')); return $out;
    }
    public function submit(string $voucherId,string $claim,string $requestId,array $input): array {
        if(!preg_match('/^req_[a-f0-9]{32}$/D',$requestId)) throw new UserError('De aanvraag is niet geldig.');
        $input=$this->validateInput($input); $claimHash=$this->hash('claim',$claim); $payloadHash=$this->hash('payload',json_encode($input,JSON_THROW_ON_ERROR));
        $reserved=$this->transaction(function() use($voucherId,$claimHash,$requestId,$input,$payloadHash) {
            $v=$this->one('SELECT * FROM vp_vouchers WHERE id=?'.$this->lock(),[$voucherId]);
            if(!$v || !$v['claim_hash'] || !hash_equals($v['claim_hash'],$claimHash)) throw new UserError('Open de toegangscode opnieuw.');
            $old=$this->one('SELECT * FROM vp_cases WHERE request_id=?',[$requestId]);
            if($old) {
                if($old['voucher_id']!==$voucherId || !hash_equals($old['claim_hash'],$claimHash) || !hash_equals($old['payload_hash'],$payloadHash)) throw new UserError('Deze aanvraag is al met andere gegevens verstuurd. Neem contact op met Variana.');
                return ['new'=>false,'case'=>$old];
            }
            if($v['state']!=='claimed' || (int)$v['claim_until']<time()) throw new UserError('Deze code is niet beschikbaar voor een nieuwe casus.');
            if(empty($this->config['live'])) throw new UserError('Nieuwe casussen zijn tijdelijk uitgeschakeld. Je code is niet verbruikt.');
            $id=uid('VAR'); $now=time();
            $this->query('INSERT INTO vp_cases (id,request_id,voucher_id,seller_id,claim_hash,payload_hash,customer_name,customer_email,organisation,title,description,state,agent_id,agent_version,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[$id,$requestId,$voucherId,$v['seller_id'],$claimHash,$payloadHash,$input['customer_name'],$input['customer_email'],$input['organisation'],$input['title'],$input['description'],'submitting',$this->config['agent_id'],(int)$this->config['agent_version'],$now,$now]);
            $this->query('UPDATE vp_vouchers SET state=?,case_id=? WHERE id=?',['submitting',$id,$voucherId]);
            return ['new'=>true,'case'=>$this->one('SELECT * FROM vp_cases WHERE id=?',[$id])];
        });
        if(!$reserved['new']) return $reserved['case'];
        $case=$reserved['case'];
        // Durable reservation exists before this single POST. Never retry it.
        $response=$this->claude('POST','/v1/sessions',[
            'agent'=>['type'=>'agent','id'=>$case['agent_id'],'version'=>(int)$case['agent_version']],
            'environment_id'=>$this->config['environment_id'],'vault_ids'=>$this->config['vault_ids'],'title'=>$input['title'],
            'initial_events'=>[['type'=>'user.message','content'=>[['type'=>'text','text'=>$input['description']]]]],
            'metadata'=>['portal_request_id'=>$case['id']],
        ]);
        $session=$response['data']['id']??null;
        if($response['status']>=200 && $response['status']<300 && is_string($session) && preg_match('/^sesn_[A-Za-z0-9]+$/D',$session)) {
            $this->markStarted($case['id'],$session,$response['request_id']);
        } else {
            $state=in_array($response['status'],[400,401,403,404,413,422,429],true)?'rejected':'uncertain';
            $this->transaction(function() use($case,$state,$response) {
                $this->query('UPDATE vp_cases SET state=?,provider_request_id=?,updated_at=? WHERE id=? AND state=?',[$state,$response['request_id'],time(),$case['id'],'submitting']);
                $this->query('UPDATE vp_vouchers SET state=? WHERE id=? AND case_id=?',[$state,$case['voucher_id'],$case['id']]);
            });
        }
        return $this->one('SELECT * FROM vp_cases WHERE id=?',[$case['id']]);
    }
    public function markStarted(string $caseId,string $sessionId,?string $providerRequestId): void {
        if(!preg_match('/^sesn_[A-Za-z0-9]+$/D',$sessionId)) throw new RuntimeException('invalid_session');
        $this->transaction(function() use($caseId,$sessionId,$providerRequestId) {
            // Same lock order as submit: voucher first, then case.
            $link=$this->one('SELECT voucher_id FROM vp_cases WHERE id=?',[$caseId]);
            if(!$link) throw new UserError('Deze casus bestaat niet.');
            $v=$this->one('SELECT * FROM vp_vouchers WHERE id=?'.$this->lock(),[$link['voucher_id']]);
            $case=$this->one('SELECT * FROM vp_cases WHERE id=?'.$this->lock(),[$caseId]);
            if(!$case || !in_array($case['state'],['submitting','uncertain','started'],true)) throw new UserError('Deze casus kan niet worden bevestigd.');
            if($case['state']==='started') { if($case['session_id']!==$sessionId) throw new UserError('Er is al een andere sessie gekoppeld.'); return; }
            if(!$v || $v['case_id']!==$caseId) throw new RuntimeException('case_link_changed');
            $this->query('UPDATE vp_cases SET state=?,session_id=?,provider_request_id=?,updated_at=? WHERE id=?',['started',$sessionId,$providerRequestId,time(),$caseId]);
            $this->query('UPDATE vp_vouchers SET state=?,used_at=?,code_cipher=NULL WHERE id=?',['started',time(),$v['id']]);
            $this->query('INSERT INTO vp_sales (id,voucher_id,case_id,seller_id,created_at) VALUES (?,?,?,?,?)',[uid('sale'),$v['id'],$caseId,$case['seller_id'],time()]);
        });
    }
    public function claude(string $method,string $path,?array $body=null): array {
        if($this->claudeTransport) return ($this->claudeTransport)($method,$path,$body);
        $key=trim((string)($this->config['api_key']??''));
        if(!$key || preg_match('/[^\x21-\x7e]/',$key) || str_contains($key,'...')) return ['status'=>0,'data'=>null,'request_id'=>null];
        $headers=['Authorization: Bearer '.$key,'Content-Type: application/json','anthropic-version: 2026-10-21','anthropic-beta: managed-agents-2026-04-01','Expect:'];
        $ch=curl_init('https://api.anthropic.com'.$path); $requestId=null;
        curl_setopt_array($ch,[CURLOPT_CUSTOMREQUEST=>$method,CURLOPT_HTTPHEADER=>$headers,CURLOPT_RETURNTRANSFER=>true,CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>8,CURLOPT_TIMEOUT=>25,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_SSL_VERIFYPEER=>true,CURLOPT_SSL_VERIFYHOST=>2,CURLOPT_HEADERFUNCTION=>function($ch,$header) use(&$requestId) {
            if(preg_match('/^request-id:\s*([A-Za-z0-9_-]{1,160})\s*$/i',$header,$m)) $requestId=$m[1]; return strlen($header);
        }]);
        if($body!==null) curl_setopt($ch,CURLOPT_POSTFIELDS,json_encode($body,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE));
        $raw=curl_exec($ch); $status=$raw===false?0:(int)curl_getinfo($ch,CURLINFO_RESPONSE_CODE); curl_close($ch);
        return ['status'=>$status,'data'=>is_string($raw)?json_decode($raw,true):null,'request_id'=>$requestId];
    }
    public function checkConnection(): bool {
        $r=$this->claude('GET','/v1/agents/'.rawurlencode($this->config['agent_id']).'?version='.(int)$this->config['agent_version']);
        return $r['status']===200 && ($r['data']['id']??null)===$this->config['agent_id'];
    }
    public function reconcile(array $actor,string $caseId,string $sessionId): void {
        $this->requireAdmin($actor);
        if(!preg_match('/^sesn_[A-Za-z0-9]+$/D',$sessionId)) throw new UserError('Controleer het Claude-sessienummer.');
        $r=$this->claude('GET','/v1/sessions/'.$sessionId);
        if($r['status']!==200 || ($r['data']['id']??null)!==$sessionId || ($r['data']['metadata']['portal_request_id']??null)!==$caseId) throw new UserError('De sessie kon niet aan deze aanvraag worden bevestigd. Er is niets opnieuw gestart.');
        $this->markStarted($caseId,$sessionId,$r['request_id']); $this->audit($actor['id'],'case_reconciled',$caseId);
    }
    public function saveSeller(array $actor,string $email,string $name): void {
        $this->requireAdmin($actor); $email=email_address($email); $name=bounded($name,120,'de naam');
        $old=$this->one('SELECT * FROM vp_users WHERE email=?',[$email]);
        if($old) { if($old['role']==='admin') throw new UserError('Dit adres is al beheerder.'); $this->query('UPDATE vp_users SET name=?,active=1 WHERE id=?',[$name,$old['id']]); $id=$old['id']; }
        else { $id=uid('usr'); $this->query('INSERT INTO vp_users (id,email,name,role,active,created_at) VALUES (?,?,?,?,1,?)',[$id,$email,$name,'seller',time()]); }
        $this->audit($actor['id'],'seller_saved',$id);
    }
    public function setSellerActive(array $actor,string $id,bool $active): void {
        $this->requireAdmin($actor); $this->query('UPDATE vp_users SET active=? WHERE id=? AND role=?',[$active?1:0,$id,'seller']); $this->audit($actor['id'],$active?'seller_enabled':'seller_disabled',$id);
    }
    public function revoke(array $actor,string $id): void {
        $this->requireAdmin($actor); $this->query('UPDATE vp_vouchers SET state=?,claim_hash=NULL WHERE id=? AND state IN (?,?)',['revoked',$id,'available','claimed']); $this->audit($actor['id'],'code_revoked',$id);
    }
    public function releaseRejected(array $actor,string $id): void {
        $this->requireAdmin($actor);
        $this->transaction(function() use($actor,$id) {
            $v=$this->one('SELECT * FROM vp_vouchers WHERE id=?'.$this->lock(),[$id]);
            if(!$v || !in_array($v['state'],['claimed','rejected'],true)) throw new UserError('Deze code kan niet worden vrijgegeven. Een onzekere casus moet eerst worden gecontroleerd.');
            $this->query('UPDATE vp_vouchers SET state=?,claim_hash=NULL,claim_until=NULL,case_id=NULL WHERE id=?',['available',$id]);
            $this->audit($actor['id'],'code_released',$id);
        });
    }
}
