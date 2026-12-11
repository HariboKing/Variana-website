<?php
declare(strict_types=1);
if (!defined('VARIANA_BOOT')) { http_response_code(404); exit; }
function h(mixed $value): string { return htmlspecialchars((string)$value,ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8'); }
function app_path(): string { return $GLOBALS['portal_base']??'/'; }
function csrf_field(): string { return '<input type="hidden" name="csrf" value="'.h($_SESSION['csrf']).'">'; }
function date_label(mixed $time): string { return $time?gmdate('d-m-Y H:i',(int)$time).' UTC':'—'; }
function state_label(string $state): string { return ['available'=>'Beschikbaar','claimed'=>'Formulier geopend','submitting'=>'Start wordt verwerkt','started'=>'Casus gestart','uncertain'=>'Controle nodig','rejected'=>'Start geweigerd','revoked'=>'Ingetrokken'][$state]??$state; }
function page_head(?array $actor,string $title): void {
    echo '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>'.h($title).' · Variana</title><link rel="stylesheet" href="'.h(app_path()).'app.css"><script src="'.h(app_path()).'app.js" defer></script></head><body><a class="skip" href="#main">Ga naar inhoud</a><header><a class="brand" href="'.h(app_path()).'">VARIANA<small>Virtual Assistant for Research, Intelligence And Navigational Advice</small></a><nav aria-label="Hoofdnavigatie">';
    if($actor) {
        echo '<a href="'.h(app_path()).'?r=verkoop">Code aanmaken</a>';
        if($actor['role']==='admin') echo '<a href="'.h(app_path()).'?r=beheer">Beheer</a><a href="'.h(app_path()).'?r=instellingen">Instellingen</a>';
        echo '<form method="post">'.csrf_field().'<input type="hidden" name="action" value="logout"><button class="quiet">Uitloggen</button></form>';
    } else echo '<a href="'.h(app_path()).'?r=inloggen">Voor verkopers</a>';
    echo '</nav></header>';
}
function page_foot(): void { echo '<footer><span>VARIANA</span><span>Onderzoek. Ontwikkeling. Besluitvorming.</span></footer></body></html>'; }
function messages(?string $error): void {
    if($error) echo '<div class="notice error" role="alert">'.h($error).'</div>';
    if(isset($_SESSION['flash'])) { echo '<div class="notice" role="status">'.h($_SESSION['flash']).'</div>'; unset($_SESSION['flash']); }
}
function input_field(string $name,string $label,string $value='',bool $required=true,int $max=200,string $type='text',string $autocomplete='off'): void {
    echo '<label for="'.h($name).'">'.h($label).($required?' <span>Verplicht</span>':'').'</label><input id="'.h($name).'" name="'.h($name).'" type="'.h($type).'" value="'.h($value).'" maxlength="'.$max.'" autocomplete="'.h($autocomplete).'"'.($required?' required':'').'>';
}
function hidden_action(string $action): string { return csrf_field().'<input type="hidden" name="action" value="'.h($action).'">'; }
function render_page(?Portal $p,?array $actor,string $route,?string $error): void {
    $staffRoutes=['verkoop','code','beheer','instellingen','casus'];
    if(in_array($route,$staffRoutes,true) && !$actor) $route='inloggen';
    if(in_array($route,['beheer','instellingen','casus'],true) && $actor && $actor['role']!=='admin') { http_response_code(403); $error='Je hebt geen toegang tot deze functie.'; $route='verkoop'; }
    page_head($actor,'Casus starten');
    if(!$p) {
        echo '<main id="main" class="single"><section class="panel"><div class="panel-body">'; messages($error); echo '<a class="button" href="'.h(app_path()).'">Terug naar inrichting</a></div></section></main>'; page_foot(); return;
    }
    if($route==='inloggen' || $route==='inlogcode') {
        echo '<main id="main" class="single"><section class="panel"><div class="panel-header"><h1>Verkoopdashboard</h1><p>Toegang voor gemachtigde verkopers</p></div><div class="panel-body">'; messages($error);
        if($route==='inlogcode') {
            echo '<p>Vul de code uit je e-mail in. De code is tien minuten geldig en werkt in deze browser.</p><form method="post">'.hidden_action('login_verify'); input_field('login_code','Inlogcode','',true,8,'text','one-time-code'); echo '<button>Inloggen</button></form><a href="'.h(app_path()).'?r=inloggen">Een nieuwe code aanvragen</a>';
        } else {
            echo '<p>Meld je aan met het e-mailadres waarmee je bij Variana bent geregistreerd.</p><form method="post">'.hidden_action('login_request'); input_field('email','E-mailadres','',true,254,'email','email'); echo '<button>Stuur mij een inlogcode</button></form>';
        }
        echo '</div></section></main>'; page_foot(); return;
    }
    if($route==='verkoop') {
        $_SESSION['issue_id']??=uid('iss');
        echo '<main id="main" class="single"><section class="intro"><p class="eyebrow">Verkoop</p><h1>Een nieuwe klantvraag begint hier.</h1><p>Aangemeld als '.h($actor['email']).'. Iedere code wordt aan jouw verkopersaccount gekoppeld.</p></section><section class="panel"><div class="panel-header"><h2>Eenmalige toegangscode</h2></div><div class="panel-body">'; messages($error);
        echo '<p>Maak een code aan en verstuur de link met de code naar je klant. De verkoop wordt geregistreerd zodra de klant een casus succesvol start.</p><form method="post">'.hidden_action('issue').'<input type="hidden" name="issue_id" value="'.h($_SESSION['issue_id']).'"><button>Nieuwe code aanmaken</button></form>';
        if(isset($_SESSION['last_voucher'])) echo '<p><a href="'.h(app_path()).'?r=code">Laatst aangemaakte code bekijken</a></p>';
        echo '</div></section></main>'; page_foot(); return;
    }
    if($route==='code') {
        try { $v=$p->voucherForSeller($actor,$_SESSION['last_voucher']??''); }
        catch(UserError $e) { echo '<main id="main" class="single"><p>'.h($e->getMessage()).'</p><a href="'.h(app_path()).'?r=verkoop">Code aanmaken</a></main>'; page_foot(); return; }
        echo '<main id="main" class="single"><section class="panel"><div class="panel-header"><h1>Toegang voor je klant</h1><p>'.h(state_label($v['state'])).'</p></div><div class="panel-body">'; messages($error);
        if($v['code']) {
            $message="Je kunt jouw Variana-casus starten via:\n".$p->publicUrl()."\n\nJouw persoonlijke toegangscode: ".$v['code']."\n\nDeze code geeft recht op één casus.";
            echo '<p>Klantlink: <a href="'.h($p->publicUrl()).'">'.h($p->publicUrl()).'</a></p><label for="customer-message">Bericht met link en code</label><textarea id="customer-message" readonly rows="6">'.h($message).'</textarea><button type="button" data-copy="customer-message">Bericht kopiëren</button><span id="copy-status" role="status"></span>';
            if(in_array($v['state'],['available','claimed'],true)) {
                echo '<hr><h2>Versturen per e-mail</h2><form method="post">'.hidden_action('send_code').'<input type="hidden" name="voucher_id" value="'.h($v['id']).'">'; input_field('recipient','E-mailadres klant',(string)($v['recipient_email']??''),true,254,'email'); echo '<button>Link en code versturen</button></form><p class="hint">Opnieuw versturen gebruikt dezelfde code en telt niet als extra verkoop.</p>';
            }
        } else echo '<p>Deze code is gebruikt. Er kan geen nieuwe casus mee worden gestart.</p>';
        echo '<p><a href="'.h(app_path()).'?r=verkoop">Terug naar code aanmaken</a></p></div></section></main>'; page_foot(); return;
    }
    if($route==='beheer') {
        echo '<main id="main" class="wide"><section class="intro"><p class="eyebrow">Beheer</p><h1>Verkopers en casussen</h1><p>Een verkoop telt wanneer de Claude-sessie bevestigd en opgeslagen is.</p></section>'; messages($error);
        $users=$p->query('SELECT u.id,u.email,u.name,u.role,u.active,COUNT(s.id) AS sales FROM vp_users u LEFT JOIN vp_sales s ON s.seller_id=u.id GROUP BY u.id,u.email,u.name,u.role,u.active ORDER BY u.name')->fetchAll();
        echo '<section class="panel"><div class="panel-body"><h2>Verkopers</h2><div class="table-scroll"><table><thead><tr><th>Naam</th><th>E-mailadres</th><th>Verkopen</th><th>Toegang</th></tr></thead><tbody>';
        foreach($users as $u) {
            echo '<tr><td>'.h($u['name']).'</td><td>'.h($u['email']).'</td><td>'.h($u['sales']).'</td><td>';
            if($u['role']==='admin') echo 'Beheerder'; else echo '<form method="post">'.hidden_action('seller_active').'<input type="hidden" name="user_id" value="'.h($u['id']).'"><input type="hidden" name="active" value="'.((int)$u['active']===1?'0':'1').'"><button class="small">'.((int)$u['active']===1?'Toegang intrekken':'Toegang herstellen').'</button></form>';
            echo '</td></tr>';
        }
        echo '</tbody></table></div><h3>Verkoper toevoegen of herstellen</h3><form method="post" class="form-grid">'.hidden_action('seller_save').'<div>'; input_field('name','Naam verkopende partij','',true,120); echo '</div><div>'; input_field('email','E-mailadres verkoper','',true,254,'email'); echo '</div><button>Verkoper opslaan</button></form></div></section>';
        $vouchers=$p->query('SELECT v.id,v.state,v.created_at,v.recipient_email,v.mail_status,u.name FROM vp_vouchers v JOIN vp_users u ON u.id=v.seller_id ORDER BY v.created_at DESC LIMIT 100')->fetchAll();
        echo '<section class="panel"><div class="panel-body"><h2>Toegangscodes</h2><p class="hint">De laatste 100 codes.</p><div class="table-scroll"><table><thead><tr><th>Aangemaakt</th><th>Verkoper</th><th>Ontvanger</th><th>Status</th><th>Beheer</th></tr></thead><tbody>';
        foreach($vouchers as $v) {
            echo '<tr><td>'.h(date_label($v['created_at'])).'</td><td>'.h($v['name']).'</td><td>'.h($v['recipient_email']??'—').'</td><td>'.h(state_label($v['state'])).($v['mail_status']==='failed'?'<br>Mail niet aangeboden':'').'</td><td>';
            if(in_array($v['state'],['available','claimed'],true)) echo '<form method="post">'.hidden_action('revoke').'<input type="hidden" name="voucher_id" value="'.h($v['id']).'"><button class="small">Code intrekken</button></form>';
            if(in_array($v['state'],['claimed','rejected'],true)) echo '<form method="post">'.hidden_action('release').'<input type="hidden" name="voucher_id" value="'.h($v['id']).'"><button class="small">Code vrijgeven</button></form>';
            echo '</td></tr>';
        }
        echo '</tbody></table></div></div></section>';
        $cases=$p->query('SELECT c.id,c.title,c.customer_name,c.customer_email,c.state,c.agent_version,c.created_at,u.name AS seller FROM vp_cases c JOIN vp_users u ON u.id=c.seller_id ORDER BY c.created_at DESC LIMIT 100')->fetchAll();
        echo '<section class="panel"><div class="panel-body"><h2>Casusregister</h2><p class="hint">De laatste 100 aanvragen. Een gestarte casus kan nog inhoudelijk in verwerking zijn.</p><div class="table-scroll"><table><thead><tr><th>Casus</th><th>Klant</th><th>Verkoper</th><th>Status</th></tr></thead><tbody>';
        foreach($cases as $c) echo '<tr><td><a href="'.h(app_path()).'?r=casus&amp;id='.h($c['id']).'">'.h($c['title']).'</a><br><span class="hint">'.h($c['id']).' · v'.h($c['agent_version']).'</span></td><td>'.h($c['customer_name']).'<br>'.h($c['customer_email']).'</td><td>'.h($c['seller']).'</td><td>'.h(state_label($c['state'])).'</td></tr>';
        echo '</tbody></table></div></div></section></main>'; page_foot(); return;
    }
    if($route==='casus') {
        $c=$p->one('SELECT c.*,u.name AS seller FROM vp_cases c JOIN vp_users u ON u.id=c.seller_id WHERE c.id=?',[is_string($_GET['id']??null)?$_GET['id']:'']);
        echo '<main id="main" class="single"><section class="panel"><div class="panel-body">'; messages($error);
        if(!$c) { http_response_code(404); echo '<h1>Casus niet gevonden</h1>'; }
        else {
            echo '<p class="eyebrow">'.h(state_label($c['state'])).'</p><h1>'.h($c['title']).'</h1><dl><dt>Referentie</dt><dd>'.h($c['id']).'</dd><dt>Klant</dt><dd>'.h($c['customer_name']).' · '.h($c['customer_email']).'</dd><dt>Organisatie</dt><dd>'.h($c['organisation']).'</dd><dt>Verkoper</dt><dd>'.h($c['seller']).'</dd><dt>Agentversie</dt><dd>'.h($c['agent_version']).'</dd><dt>Claude-sessie</dt><dd>'.h($c['session_id']??'Nog niet bevestigd').'</dd></dl><h2>Oorspronkelijke vraag</h2><pre class="question">'.h($c['description']).'</pre>';
            if(in_array($c['state'],['submitting','uncertain'],true)) {
                echo '<hr><h2>Sessie controleren</h2><p>Zoek de referentie in de metadata van Claude-sessies. Alleen een sessie met diezelfde referentie kan worden gekoppeld. Deze handeling start geen nieuwe sessie.</p><form method="post">'.hidden_action('reconcile').'<input type="hidden" name="case_id" value="'.h($c['id']).'">'; input_field('session_id','Bestaand Claude-sessienummer','',true,80); echo '<button>Bestaande sessie controleren en koppelen</button></form>';
            }
        }
        echo '<p><a href="'.h(app_path()).'?r=beheer">Terug naar beheer</a></p></div></section></main>'; page_foot(); return;
    }
    if($route==='instellingen') {
        echo '<main id="main" class="single"><section class="panel"><div class="panel-header"><h1>Verwerkingsinstellingen</h1></div><div class="panel-body">'; messages($error);
        echo '<p>Nieuwe aanvragen gebruiken de ingestelde versie. Bestaande sessies blijven op hun oorspronkelijke versie.</p><form method="post">'.hidden_action('settings');
        input_field('agent_version','Claude-agentversie',(string)$p->config['agent_version'],true,6,'number');
        echo '<label for="api_key">API-sleutel vervangen <span>Optioneel</span></label><input id="api_key" name="api_key" type="password" autocomplete="new-password"><p class="hint">Laat leeg om de opgeslagen sleutel te behouden.</p><label class="checkbox"><input name="live" type="checkbox" value="1"'.(!empty($p->config['live'])?' checked':'').'> Nieuwe casussen toestaan</label><button>Opslaan en verbinding controleren</button></form><p class="hint">Deze controle leest alleen de agentversie. Er wordt geen casus gestart. Resultaten blijven in Google Drive.</p></div></section></main>'; page_foot(); return;
    }
    $voucher=$p->claimedVoucher($_SESSION['voucher_id']??'',$_SESSION['claim']);
    if($voucher && $voucher['case_id']) {
        $c=$p->caseForClaim($voucher['case_id'],$_SESSION['claim']);
        echo '<main id="main" class="single"><section class="panel"><div class="panel-header"><h1>Ontvangst</h1></div><div class="panel-body">'; messages($error);
        if($c) {
            echo '<h2>'.h(state_label($c['state'])).'</h2>';
            echo $c['state']==='started'?'<p>Je casus is gestart. Variana verwerkt je vraag verder; je kunt deze pagina sluiten. Het resultaat wordt door het Variana-team gecontroleerd.</p>':'<p>Deze aanvraag is vastgelegd. Dien dezelfde casus niet opnieuw in. Laat Variana de status controleren met de onderstaande referentie.</p>';
            echo '<div class="reference"><strong>Referentie</strong><br>'.h($c['id']).'</div>';
        } else echo '<p>Laat Variana de aanvraag controleren voordat je opnieuw indient.</p>';
        echo '</div></section></main>'; page_foot(); return;
    }
    echo '<main id="main" class="customer"><section class="intro"><p class="eyebrow">Een nieuwe vraag begint hier</p><h1>Geef je casus<br> een helder begin.</h1><p class="lead">Beschrijf de klantvraag in je eigen woorden. Variana neemt de oorspronkelijke input mee in de uitwerking.</p></section><section class="panel"><div class="panel-header"><h2>'.($voucher?'Jouw casus':'Toegang tot Variana').'</h2><p>'.($voucher?'Je code geeft toegang tot één casus.':'Gebruik de code die je van je verkoper hebt ontvangen.').'</p></div><div class="panel-body">'; messages($error);
    if($voucher && $voucher['state']==='claimed') {
        $draft=$_SESSION['draft']??[]; $_SESSION['request_id']??=uid('req');
        echo '<form method="post">'.hidden_action('submit_case').'<input type="hidden" name="request_id" value="'.h($_SESSION['request_id']).'">';
        input_field('customer_name','Naam',$draft['customer_name']??'',true,120,'text','name'); input_field('customer_email','E-mailadres',$draft['customer_email']??'',true,254,'email','email'); input_field('organisation','Organisatie',$draft['organisation']??'',false,200,'text','organization'); input_field('title','Casustitel',$draft['title']??'',true,200);
        echo '<label for="description">Casusomschrijving <span>Verplicht</span></label><textarea id="description" name="description" maxlength="50000" rows="9" required>'.h($draft['description']??'').'</textarea><p class="hint">Je vraag wordt ongewijzigd meegestuurd. Maximaal 50.000 tekens. Je naam, e-mailadres en vraag worden vastgelegd in het besloten casusregister.</p><button>Start casus</button><p class="hint">Je ontvangt hier een bevestiging zodra je casus is gestart.</p></form>';
    } else {
        echo '<form method="post">'.hidden_action('unlock'); input_field('code','Eenmalige toegangscode','',true,40); echo '<button>Formulier openen</button></form>';
    }
    echo '</div></section></main>'; page_foot();
}
