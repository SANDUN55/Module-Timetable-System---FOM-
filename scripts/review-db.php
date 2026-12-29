<?php

// Called only from the dedicated Windows review checkout.
if (PHP_SAPI !== 'cli' || realpath(getenv('LOCALAPPDATA').'/MTS-Review/mts-api') !== getcwd()) {
    exit(1);
}
$state = '../.tmp/review';
if (!is_file('.env')) {
    $id = 'mtsreview'.bin2hex(random_bytes(5));
    $secret = bin2hex(random_bytes(20));
    $db = new PDO('mysql:host=127.0.0.1;port=3306', 'root', getenv('MTS_SETUP_PASSWORD') ?: '');
    $db->exec("CREATE USER '$id'@'localhost' IDENTIFIED BY '$secret'");
    foreach ([$id, $id.'lab'] as $name) {
        $db->exec("CREATE DATABASE $name CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
        $db->exec("GRANT ALL ON $name.* TO '$id'@'localhost'");
    }
    $db->exec("USE {$id}lab");
    $db->exec("CREATE TABLE lab (lab_code INT PRIMARY KEY, lab_nm VARCHAR(100), lab_id VARCHAR(20),
        lab_dep INT, lab_seat INT, lab_st_tm TIME, lab_en_tm TIME, lab_des VARCHAR(500),
        lab_alerts VARCHAR(500), lab_status CHAR(1), lab_type CHAR(1))");
    $db->exec("INSERT INTO lab VALUES (1,'Demo Lab','D1',1,30,'08:00','18:00','','','1','L')");
    $db->exec("CREATE TABLE reserve (res_id INT AUTO_INCREMENT PRIMARY KEY, lab_code INT, res_dep INT,
        res_date DATE, st_tm TIME, en_time TIME, pos INT, batch INT, bgroup VARCHAR(20), reason VARCHAR(100),
        remarks VARCHAR(500), res_source CHAR(1), res_by VARCHAR(20), res_on DATETIME, res_ip VARCHAR(45),
        res_st INT, st_change_by VARCHAR(50), st_change_on DATETIME, st_change_ip VARCHAR(45),
        res_edit CHAR(1), res_edit_date DATE, res_edit_by VARCHAR(20), res_edit_ip VARCHAR(45))");
    $key = base64_encode(random_bytes(32));
    $settings = <<<ENV
APP_NAME=MTS
APP_KEY=base64:$key
APP_ENV=review
APP_DEBUG=false
APP_URL=http://127.0.0.1:8787
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=$id
DB_USERNAME=$id
DB_PASSWORD=$secret
LAB_DB_DATABASE={$id}lab
STAFFMED_DB_DATABASE={$id}disabled
STAFF_DIRECTORY_ENABLED=false
MAIL_MAILER=array
SESSION_DRIVER=file
CACHE_STORE=file
QUEUE_CONNECTION=database
ENV;
    if (!file_put_contents('.env', $settings."\n") || !file_put_contents("$state/id", $id)) {
        throw new RuntimeException('Unable to save review configuration.');
    }
}
$id = trim(file_get_contents("$state/id"));
if (!preg_match('/^mtsreview[a-f0-9]{10}$/D', $id)) throw new RuntimeException('Invalid review ID.');
$env = parse_ini_file('.env', false, INI_SCANNER_RAW);
if ($env['DB_DATABASE'] !== $id || $env['DB_USERNAME'] !== $id || $env['LAB_DB_DATABASE'] !== $id.'lab'
    || $env['DB_HOST'] !== '127.0.0.1' || $env['APP_ENV'] !== 'review') {
    throw new RuntimeException('Unexpected review settings.');
}
$db = new PDO("mysql:host=127.0.0.1;dbname=$id", $id, $env['DB_PASSWORD']);
if ($argv[1] === 'backup') {
    $target = realpath($state).'/'.date('Ymd-His').'-'.bin2hex(random_bytes(3)).'.sql';
    $process = proc_open(['mysqldump.exe','--no-defaults','-h127.0.0.1',"-u$id",'--single-transaction',
        '--result-file='.$target.'.part','--databases',$id,$id.'lab'], [1=>STDOUT,2=>STDERR], $pipes,
        null, ['MYSQL_PWD'=>$env['DB_PASSWORD']] + getenv());
    if (!$process || proc_close($process) !== 0 || !filesize($target.'.part') || !rename($target.'.part', $target)) {
        throw new RuntimeException('Backup failed. Migrations cancelled.');
    }
    echo "Backup saved to $target\n";
}
if ($argv[1] === 'seed') {
    $password = bin2hex(random_bytes(8));
    $stmt = $db->prepare("INSERT INTO users (username,name,password,role_id,is_active,user_auth)
        VALUES ('reviewer','Demo Reviewer',?,1,1,'m')");
    if (!file_put_contents("$state/login.txt", $password)) throw new RuntimeException('Cannot save demo login.');
    $stmt->execute([password_hash($password, PASSWORD_BCRYPT)]);
}
