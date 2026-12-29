
/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `dep` (
  `dep_code` smallint(6) NOT NULL AUTO_INCREMENT,
  `dep_nm` varchar(100) NOT NULL,
  `dep_acc` varchar(50) NOT NULL,
  `dep_alerts` varchar(500) NOT NULL,
  `dep_cat` char(1) NOT NULL COMMENT 'M:Module Name, D:Department, H:Hospital Name',
  PRIMARY KEY (`dep_code`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `dep1` (
  `dep_code` smallint(6) NOT NULL AUTO_INCREMENT,
  `dep_nm` varchar(100) NOT NULL,
  `dep_acc` varchar(50) NOT NULL,
  `dep_alerts` varchar(500) NOT NULL,
  PRIMARY KEY (`dep_code`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `lab` (
  `lab_code` int(11) NOT NULL,
  `lab_nm` varchar(100) NOT NULL,
  `lab_id` varchar(20) NOT NULL,
  `lab_dep` smallint(6) NOT NULL,
  `lab_seat` smallint(6) NOT NULL,
  `lab_st_tm` time NOT NULL,
  `lab_en_tm` time NOT NULL,
  `lab_des` varchar(500) NOT NULL,
  `lab_alerts` varchar(500) NOT NULL COMMENT 'e mail address list to send alerts',
  `lab_status` char(1) NOT NULL DEFAULT '1',
  `lab_type` char(1) NOT NULL DEFAULT 'L',
  PRIMARY KEY (`lab_code`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `pos` (
  `pos_code` smallint(6) NOT NULL,
  `pos_name` varchar(100) NOT NULL,
  `pos_status` tinyint(1) NOT NULL,
  PRIMARY KEY (`pos_code`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `reserve` (
  `res_id` int(11) NOT NULL AUTO_INCREMENT,
  `lab_code` int(11) NOT NULL,
  `res_dep` smallint(6) NOT NULL COMMENT 'Department that  lab  reserved for',
  `res_date` date NOT NULL,
  `st_tm` time NOT NULL,
  `en_time` time NOT NULL,
  `pos` smallint(6) NOT NULL,
  `batch` int(11) NOT NULL,
  `bgroup` varchar(20) NOT NULL,
  `reason` varchar(100) NOT NULL,
  `remarks` varchar(500) NOT NULL,
  `res_source` char(1) NOT NULL DEFAULT 'D' COMMENT 'D-direct reserve, T-through timetable system	',
  `res_by` varchar(20) NOT NULL COMMENT 'Resrved Account Name',
  `res_on` datetime NOT NULL,
  `res_ip` varchar(20) NOT NULL,
  `res_st` smallint(6) NOT NULL,
  `st_change_by` varchar(50) NOT NULL,
  `st_change_on` datetime NOT NULL,
  `st_change_ip` varchar(20) NOT NULL,
  `res_edit` char(1) NOT NULL,
  `res_edit_date` date NOT NULL,
  `res_edit_by` varchar(20) NOT NULL,
  `res_edit_ip` varchar(20) NOT NULL,
  PRIMARY KEY (`res_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `reserve0` (
  `res_id` int(11) NOT NULL AUTO_INCREMENT,
  `lab_code` int(11) NOT NULL,
  `res_dep` smallint(6) NOT NULL COMMENT 'Department that  lab  reserved for',
  `res_date` date NOT NULL,
  `st_tm` time NOT NULL,
  `en_time` time NOT NULL,
  `pos` smallint(6) NOT NULL,
  `batch` int(11) NOT NULL,
  `bgroup` varchar(20) NOT NULL,
  `reason` varchar(100) NOT NULL,
  `remarks` varchar(500) NOT NULL,
  `res_source` char(1) NOT NULL DEFAULT 'D' COMMENT 'D-direct reserve, T-through timetable system	',
  `res_by` varchar(20) NOT NULL COMMENT 'Resrved Account Name',
  `res_on` datetime NOT NULL,
  `res_ip` varchar(20) NOT NULL,
  `res_st` smallint(6) NOT NULL,
  `st_change_by` varchar(50) NOT NULL,
  `st_change_on` datetime NOT NULL,
  `st_change_ip` varchar(20) NOT NULL,
  `res_edit` char(1) NOT NULL,
  `res_edit_date` date NOT NULL,
  `res_edit_by` varchar(20) NOT NULL,
  `res_edit_ip` varchar(20) NOT NULL,
  PRIMARY KEY (`res_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `user_groups` (
  `grp_id` smallint(6) NOT NULL,
  `grp_nm` varchar(50) NOT NULL,
  PRIMARY KEY (`grp_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `user_log` (
  `uname` varchar(50) NOT NULL,
  `lastlog` datetime NOT NULL,
  `log_ip` varchar(20) NOT NULL,
  `usr_act` varchar(500) NOT NULL,
  PRIMARY KEY (`uname`,`lastlog`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `users` (
  `uname` varchar(50) NOT NULL,
  `pwd` varchar(100) NOT NULL,
  `usr_st` smallint(6) NOT NULL,
  `usr_grp` smallint(6) NOT NULL,
  PRIMARY KEY (`uname`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;
