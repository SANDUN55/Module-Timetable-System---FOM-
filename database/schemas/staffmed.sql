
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
SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE VIEW `allstafflist` AS SELECT
 1 AS `st_id`,
  1 AS `t_nm`,
  1 AS `firstname`,
  1 AS `surname`,
  1 AS `username`,
  1 AS `staffcode`,
  1 AS `st_cat`,
  1 AS `staff_cat_nm`,
  1 AS `desig`,
  1 AS `postnm`,
  1 AS `st_em`,
  1 AS `img`,
  1 AS `url`,
  1 AS `remark`,
  1 AS `dep_seniority`,
  1 AS `onleave`,
  1 AS `dep_code`,
  1 AS `div_nm`,
  1 AS `head_dean`,
  1 AS `cadre` */;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE VIEW `allstafflist2` AS SELECT
 1 AS `st_id`,
  1 AS `t_nm`,
  1 AS `firstname`,
  1 AS `surname`,
  1 AS `username`,
  1 AS `staffcode`,
  1 AS `st_cat`,
  1 AS `staff_cat_nm`,
  1 AS `desig`,
  1 AS `postnm`,
  1 AS `st_em`,
  1 AS `img`,
  1 AS `url`,
  1 AS `remark`,
  1 AS `dep_seniority`,
  1 AS `onleave`,
  1 AS `dep_code`,
  1 AS `div_nm`,
  1 AS `head_dean`,
  1 AS `cadre` */;
SET character_set_client = @saved_cs_client;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `attendance` (
  `m_id` int(11) NOT NULL,
  `st_id` int(11) NOT NULL,
  `status` varchar(5) NOT NULL,
  `timestamp` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `last_modified` timestamp NOT NULL DEFAULT '0000-00-00 00:00:00',
  `source` varchar(10) NOT NULL,
  PRIMARY KEY (`m_id`,`st_id`),
  CONSTRAINT `attendance_ibfk_1` FOREIGN KEY (`m_id`) REFERENCES `meetings` (`m_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE VIEW `ch_admin_academics` AS SELECT
 1 AS `div_id`,
  1 AS `pos_id`,
  1 AS `pos_nm`,
  1 AS `div_nm`,
  1 AS `staff_id`,
  1 AS `empcode` */;
SET character_set_client = @saved_cs_client;
SET @saved_cs_client     = @@character_set_client;
SET character_set_client = utf8;
/*!50001 CREATE VIEW `ch_meetingattendance` AS SELECT
 1 AS `m_id`,
  1 AS `div_id`,
  1 AS `div_nm`,
  1 AS `date`,
  1 AS `st_id`,
  1 AS `status`,
  1 AS `timestamp`,
  1 AS `last_modified`,
  1 AS `source`,
  1 AS `firstname`,
  1 AS `surname`,
  1 AS `st_em`,
  1 AS `empcode`,
  1 AS `start_time`,
  1 AS `end_time` */;
SET character_set_client = @saved_cs_client;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `designation` (
  `des_id` int(2) NOT NULL,
  `desig` varchar(50) NOT NULL,
  `st_cat` int(11) NOT NULL,
  PRIMARY KEY (`des_id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `div_pos` (
  `div_id` int(11) NOT NULL,
  `pos_id` tinyint(4) NOT NULL,
  PRIMARY KEY (`div_id`,`pos_id`),
  KEY `pos_id` (`pos_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `div_pos_staff` (
  `div_id` int(11) NOT NULL,
  `pos_id` tinyint(4) NOT NULL,
  `staff_id` int(11) NOT NULL,
  `remarks` varchar(500) DEFAULT NULL,
  `seniority` int(5) DEFAULT NULL,
  PRIMARY KEY (`div_id`,`pos_id`,`staff_id`),
  KEY `staff_id` (`staff_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `divisioncategory` (
  `cat_id` int(11) NOT NULL AUTO_INCREMENT,
  `cat_name` varchar(100) NOT NULL,
  PRIMARY KEY (`cat_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `divisions` (
  `div_id` int(11) NOT NULL AUTO_INCREMENT,
  `div_nm` varchar(200) NOT NULL,
  `div_cat` int(11) DEFAULT NULL,
  `email` varchar(100) NOT NULL,
  `depcode` int(11) DEFAULT 0,
  PRIMARY KEY (`div_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `eistaff` (
  `st_id` tinyint(4) NOT NULL,
  `nic` tinyint(4) NOT NULL,
  `empcode` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `desig_id` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `events` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `title` varchar(255) CHARACTER SET utf8 COLLATE utf8_unicode_ci NOT NULL,
  `description` text CHARACTER SET utf8 COLLATE utf8_unicode_ci NOT NULL,
  `location` varchar(255) CHARACTER SET utf8 COLLATE utf8_unicode_ci DEFAULT NULL,
  `date` date NOT NULL,
  `time_from` time NOT NULL,
  `time_to` time NOT NULL,
  `google_calendar_event_id` varchar(255) CHARACTER SET utf8 COLLATE utf8_unicode_ci DEFAULT NULL,
  `created` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `leave_types` (
  `leave_type_id` int(11) NOT NULL AUTO_INCREMENT,
  `leave_type` varchar(100) NOT NULL,
  PRIMARY KEY (`leave_type_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `leaves` (
  `lid` int(11) NOT NULL AUTO_INCREMENT,
  `st_id` int(11) NOT NULL,
  `leave_type` int(11) NOT NULL,
  `sdate` date NOT NULL,
  `edate` date NOT NULL,
  `remark` varchar(200) NOT NULL,
  PRIMARY KEY (`lid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `locations` (
  `location_id` int(11) NOT NULL AUTO_INCREMENT,
  `location_name` varchar(200) NOT NULL,
  PRIMARY KEY (`location_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `medicalpost` (
  `post_id` tinyint(4) NOT NULL AUTO_INCREMENT,
  `postnm` varchar(150) NOT NULL,
  PRIMARY KEY (`post_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `meetings` (
  `m_id` int(11) NOT NULL AUTO_INCREMENT,
  `div_id` int(11) NOT NULL,
  `date` date NOT NULL,
  `start_time` time NOT NULL,
  `end_time` time NOT NULL,
  `m_no` int(11) NOT NULL,
  `location` varchar(200) NOT NULL,
  `resource_files` varchar(1000) NOT NULL,
  `remark` varchar(500) NOT NULL,
  `mark_status` tinyint(1) NOT NULL DEFAULT 0,
  `add_dt` datetime NOT NULL DEFAULT current_timestamp(),
  `event_id` varchar(150) DEFAULT NULL,
  PRIMARY KEY (`m_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `position` (
  `pos_id` tinyint(4) NOT NULL AUTO_INCREMENT,
  `pos_nm` varchar(100) NOT NULL,
  PRIMARY KEY (`pos_id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `rgstafflist` (
  `st_id` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `staffcode` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `url` tinyint(4) NOT NULL,
  `remark` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `onleave` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `rgstafflist2` (
  `st_id` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `staffcode` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `url` tinyint(4) NOT NULL,
  `remark` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `onleave` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staff` (
  `st_id` int(11) NOT NULL AUTO_INCREMENT,
  `title_id` tinyint(4) NOT NULL,
  `firstname` varchar(100) NOT NULL,
  `surname` varchar(200) NOT NULL,
  `st_em` varchar(100) NOT NULL,
  `st_em_secondary` varchar(100) NOT NULL,
  `desig_id` tinyint(4) NOT NULL,
  `medipost_id` int(11) DEFAULT NULL,
  `dep_code` int(11) NOT NULL,
  `dep_seniority` int(11) NOT NULL DEFAULT 0,
  `st_cat` smallint(6) NOT NULL DEFAULT 1,
  `st_sts` char(1) NOT NULL DEFAULT '1',
  `img` varchar(500) NOT NULL,
  `url` varchar(1000) NOT NULL DEFAULT 'https://medicine.kln.ac.lk/',
  `remark` varchar(100) DEFAULT NULL,
  `onleave` tinyint(4) NOT NULL DEFAULT 0,
  `username` varchar(50) NOT NULL,
  `staffcode` varchar(10) NOT NULL,
  `empcode` varchar(30) NOT NULL,
  `nic` varchar(20) NOT NULL,
  `web` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`st_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staff-w` (
  `st_id` int(11) NOT NULL AUTO_INCREMENT,
  `title_id` tinyint(4) NOT NULL,
  `firstname` varchar(100) NOT NULL,
  `surname` varchar(200) NOT NULL,
  `st_em` varchar(100) NOT NULL,
  `st_em_secondary` varchar(100) NOT NULL,
  `desig_id` tinyint(4) NOT NULL,
  `medipost_id` int(11) DEFAULT NULL,
  `dep_code` int(11) NOT NULL,
  `dep_seniority` int(11) NOT NULL DEFAULT 0,
  `st_cat` smallint(6) NOT NULL DEFAULT 1,
  `st_sts` char(1) NOT NULL DEFAULT '1',
  `img` varchar(500) NOT NULL,
  `url` varchar(1000) NOT NULL DEFAULT 'https://medicine.kln.ac.lk/',
  `remark` varchar(100) DEFAULT NULL,
  `onleave` tinyint(4) NOT NULL DEFAULT 0,
  `username` varchar(50) NOT NULL,
  `staffcode` varchar(10) NOT NULL,
  `empcode` int(11) NOT NULL,
  `nic` varchar(20) NOT NULL,
  `web` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`st_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staff2` (
  `st_id` int(11) NOT NULL AUTO_INCREMENT,
  `title_id` tinyint(4) NOT NULL,
  `firstname` varchar(100) NOT NULL,
  `surname` varchar(200) NOT NULL,
  `st_em` varchar(100) NOT NULL,
  `st_em_secondary` varchar(100) NOT NULL,
  `desig_id` tinyint(4) NOT NULL,
  `medipost_id` int(11) DEFAULT NULL,
  `dep_code` int(11) NOT NULL,
  `dep_seniority` int(11) NOT NULL DEFAULT 0,
  `st_cat` smallint(6) NOT NULL DEFAULT 1,
  `st_sts` char(1) NOT NULL DEFAULT '1',
  `img` varchar(500) NOT NULL,
  `url` varchar(1000) NOT NULL DEFAULT 'https://medicine.kln.ac.lk/',
  `remark` varchar(100) DEFAULT NULL,
  `onleave` tinyint(4) NOT NULL DEFAULT 0,
  `username` varchar(50) NOT NULL,
  `staffcode` varchar(10) NOT NULL,
  PRIMARY KEY (`st_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staff3` (
  `st_id` int(11) NOT NULL AUTO_INCREMENT,
  `title_id` tinyint(4) NOT NULL,
  `firstname` varchar(100) NOT NULL,
  `surname` varchar(200) NOT NULL,
  `st_em` varchar(100) NOT NULL,
  `st_em_secondary` varchar(100) NOT NULL,
  `desig_id` tinyint(4) NOT NULL,
  `medipost_id` int(11) DEFAULT NULL,
  `dep_code` int(11) NOT NULL,
  `dep_seniority` int(11) NOT NULL DEFAULT 0,
  `st_cat` smallint(6) NOT NULL DEFAULT 1,
  `st_sts` char(1) NOT NULL DEFAULT '1',
  `img` varchar(500) NOT NULL,
  `url` varchar(1000) NOT NULL DEFAULT 'https://medicine.kln.ac.lk/',
  `remark` varchar(100) DEFAULT NULL,
  `onleave` tinyint(4) NOT NULL DEFAULT 0,
  `username` varchar(50) NOT NULL,
  `staffcode` varchar(10) NOT NULL,
  `empcode` int(11) NOT NULL,
  `nic` varchar(20) NOT NULL,
  PRIMARY KEY (`st_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staff_local` (
  `st_id` int(11) NOT NULL AUTO_INCREMENT,
  `title_id` tinyint(4) NOT NULL,
  `firstname` varchar(100) NOT NULL,
  `surname` varchar(200) NOT NULL,
  `st_em` varchar(100) NOT NULL,
  `st_em_secondary` varchar(100) NOT NULL,
  `desig_id` tinyint(4) NOT NULL,
  `medipost_id` int(11) DEFAULT NULL,
  `dep_code` int(11) NOT NULL,
  `dep_seniority` int(11) NOT NULL DEFAULT 0,
  `st_cat` smallint(6) NOT NULL DEFAULT 1,
  `st_sts` char(1) NOT NULL DEFAULT '1',
  `img` varchar(500) NOT NULL,
  `url` varchar(1000) NOT NULL DEFAULT 'http://medicine.kln.ac.lk/',
  `remark` varchar(100) DEFAULT NULL,
  `onleave` tinyint(4) NOT NULL DEFAULT 0,
  `username` varchar(50) NOT NULL,
  `staffcode` varchar(10) NOT NULL,
  PRIMARY KEY (`st_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staffcategory` (
  `staff_cat_id` int(11) NOT NULL AUTO_INCREMENT,
  `staff_cat_nm` varchar(200) NOT NULL,
  PRIMARY KEY (`staff_cat_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `stafflist` (
  `st_id` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `staffcode` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `url` tinyint(4) NOT NULL,
  `remark` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `onleave` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `stafflist1` (
  `st_id` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `staffcode` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `url` tinyint(4) NOT NULL,
  `staff_remarks` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `onleave` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `stafflist2` (
  `st_id` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `staffcode` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `url` tinyint(4) NOT NULL,
  `remark` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `onleave` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `stafflistold` (
  `st_id` tinyint(4) NOT NULL,
  `t_nm` tinyint(4) NOT NULL,
  `firstname` tinyint(4) NOT NULL,
  `surname` tinyint(4) NOT NULL,
  `username` tinyint(4) NOT NULL,
  `staffcode` tinyint(4) NOT NULL,
  `st_cat` tinyint(4) NOT NULL,
  `staff_cat_nm` tinyint(4) NOT NULL,
  `desig` tinyint(4) NOT NULL,
  `postnm` tinyint(4) NOT NULL,
  `st_em` tinyint(4) NOT NULL,
  `img` tinyint(4) NOT NULL,
  `url` tinyint(4) NOT NULL,
  `staff_remarks` tinyint(4) NOT NULL,
  `dep_seniority` tinyint(4) NOT NULL,
  `onleave` tinyint(4) NOT NULL,
  `dep_code` tinyint(4) NOT NULL,
  `div_nm` tinyint(4) NOT NULL,
  `head_dean` tinyint(4) NOT NULL,
  `cadre` tinyint(4) NOT NULL
) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `staffmeeting` (
  `stm_id` int(11) NOT NULL AUTO_INCREMENT,
  `com_id` int(11) NOT NULL,
  `stm_nm` varchar(150) NOT NULL,
  `stm_email` varchar(150) NOT NULL,
  `stm_org` varchar(100) NOT NULL,
  `stm_st` int(11) NOT NULL,
  PRIMARY KEY (`stm_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `tempnstaff` (
  `emp` int(11) NOT NULL,
  `eml` varchar(100) NOT NULL,
  `tmpid` int(11) NOT NULL AUTO_INCREMENT,
  PRIMARY KEY (`tmpid`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `tempstaff` (
  `EMPNO` int(11) NOT NULL,
  `semail` varchar(50) NOT NULL,
  `IDNO` varchar(50) NOT NULL,
  `tmpid` int(11) NOT NULL AUTO_INCREMENT,
  PRIMARY KEY (`tmpid`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `title` (
  `t_id` tinyint(4) NOT NULL AUTO_INCREMENT,
  `t_nm` varchar(50) NOT NULL,
  PRIMARY KEY (`t_id`)
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `user_cat` (
  `cat_id` int(11) NOT NULL AUTO_INCREMENT,
  `cat_name` varchar(50) NOT NULL,
  PRIMARY KEY (`cat_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `user_cat0` (
  `cat_id` int(11) NOT NULL AUTO_INCREMENT,
  `cat_name` varchar(10) NOT NULL,
  PRIMARY KEY (`cat_id`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!40101 SET character_set_client = utf8 */;
CREATE TABLE `users` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `password` varchar(255) NOT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `category` int(11) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  KEY `Category` (`category`)
) ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;
/*!40101 SET character_set_client = @saved_cs_client */;
/*!50003 SET @saved_sql_mode       = @@sql_mode */ ;
/*!50003 SET sql_mode              = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION' */ ;
/*!50003 SET @saved_cs_client      = @@character_set_client */ ;
/*!50003 SET @saved_cs_results     = @@character_set_results */ ;
/*!50003 SET @saved_col_connection = @@collation_connection */ ;
/*!50003 SET character_set_client  = utf8 */ ;
/*!50003 SET character_set_results = utf8 */ ;
/*!50003 SET collation_connection  = utf8_general_ci */ ;
DELIMITER ;;
CREATE PROCEDURE `get_apprPersons`(IN empCode varchar(6))
BEGIN
set @depId=(select dep_code from staff where staff.empcode=empCode);
if @depId IS NOT NULL THEN
select * from ch_vmsinfo where div_id=@depId
UNION
SELECT * from ch_vmsinfo where pos_id IN (1,13) or desig_id IN (65,128,129);
ELSE
select 'Employee not found';
END IF;
END ;;
DELIMITER ;
/*!50003 SET sql_mode              = @saved_sql_mode */ ;
/*!50003 SET character_set_client  = @saved_cs_client */ ;
/*!50003 SET character_set_results = @saved_cs_results */ ;
/*!50003 SET collation_connection  = @saved_col_connection */ ;
/*!50001 DROP VIEW IF EXISTS `allstafflist`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_unicode_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 SQL SECURITY DEFINER */
/*!50001 VIEW `allstafflist` AS select `s`.`st_id` AS `st_id`,`t`.`t_nm` AS `t_nm`,`s`.`firstname` AS `firstname`,`s`.`surname` AS `surname`,`s`.`username` AS `username`,`s`.`staffcode` AS `staffcode`,`s`.`st_cat` AS `st_cat`,`sc`.`staff_cat_nm` AS `staff_cat_nm`,`d`.`desig` AS `desig`,`m`.`postnm` AS `postnm`,`s`.`st_em` AS `st_em`,`s`.`img` AS `img`,`s`.`url` AS `url`,`s`.`remark` AS `remark`,`s`.`dep_seniority` AS `dep_seniority`,`s`.`onleave` AS `onleave`,`s`.`dep_code` AS `dep_code`,`dv`.`div_nm` AS `div_nm`,max(case when `p`.`pos_id` = 2 or `p`.`pos_id` = 1 or `p`.`pos_id` = 10 or `p`.`pos_id` = 4 or `p`.`pos_id` = 13 then `p`.`pos_nm` end) AS `head_dean`,max(case when `p`.`pos_id` = 3 then `p`.`pos_nm` end) AS `cadre` from (((((((`staff` `s` join `title` `t` on(`s`.`title_id` = `t`.`t_id`)) join `designation` `d` on(`s`.`desig_id` = `d`.`des_id`)) join `staffcategory` `sc` on(`sc`.`staff_cat_id` = `s`.`st_cat`)) left join `medicalpost` `m` on(`m`.`post_id` = `s`.`medipost_id`)) left join `div_pos_staff` `dps` on(`s`.`st_id` = `dps`.`staff_id`)) left join `divisions` `dv` on(`s`.`dep_code` = `dv`.`div_id`)) left join `position` `p` on(`dps`.`pos_id` = `p`.`pos_id`)) where `s`.`st_sts` = 1 group by `s`.`st_id` order by `s`.`st_id` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `allstafflist2`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_unicode_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 SQL SECURITY DEFINER */
/*!50001 VIEW `allstafflist2` AS select `s`.`st_id` AS `st_id`,`t`.`t_nm` AS `t_nm`,`s`.`firstname` AS `firstname`,`s`.`surname` AS `surname`,`s`.`username` AS `username`,`s`.`staffcode` AS `staffcode`,`s`.`st_cat` AS `st_cat`,`sc`.`staff_cat_nm` AS `staff_cat_nm`,`d`.`desig` AS `desig`,`m`.`postnm` AS `postnm`,`s`.`st_em` AS `st_em`,`s`.`img` AS `img`,`s`.`url` AS `url`,`s`.`remark` AS `remark`,`s`.`dep_seniority` AS `dep_seniority`,`s`.`onleave` AS `onleave`,`s`.`dep_code` AS `dep_code`,`dv`.`div_nm` AS `div_nm`,max(case when `p`.`pos_id` = 2 or `p`.`pos_id` = 1 or `p`.`pos_id` = 10 or `p`.`pos_id` = 4 then `p`.`pos_nm` end) AS `head_dean`,max(case when `p`.`pos_id` = 3 then `p`.`pos_nm` end) AS `cadre` from (((((((`staff` `s` join `title` `t` on(`s`.`title_id` = `t`.`t_id`)) join `designation` `d` on(`s`.`desig_id` = `d`.`des_id`)) join `staffcategory` `sc` on(`sc`.`staff_cat_id` = `s`.`st_cat`)) left join `medicalpost` `m` on(`m`.`post_id` = `s`.`medipost_id`)) left join `div_pos_staff` `dps` on(`s`.`st_id` = `dps`.`staff_id`)) left join `divisions` `dv` on(`s`.`dep_code` = `dv`.`div_id`)) left join `position` `p` on(`dps`.`pos_id` = `p`.`pos_id`)) where `s`.`st_sts` = 1 group by `s`.`st_id` order by `s`.`st_id` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `ch_admin_academics`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8mb4 */;
/*!50001 SET character_set_results     = utf8mb4 */;
/*!50001 SET collation_connection      = utf8mb4_general_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 SQL SECURITY DEFINER */
/*!50001 VIEW `ch_admin_academics` AS select `t1`.`div_id` AS `div_id`,`t1`.`pos_id` AS `pos_id`,`t4`.`pos_nm` AS `pos_nm`,`t3`.`div_nm` AS `div_nm`,`t1`.`staff_id` AS `staff_id`,`t2`.`empcode` AS `empcode` from (((`div_pos_staff` `t1` join `staff` `t2`) join `divisions` `t3`) join `position` `t4`) where `t1`.`staff_id` = `t2`.`st_id` and `t1`.`div_id` = `t3`.`div_id` and `t1`.`pos_id` = `t4`.`pos_id` and `t1`.`pos_id` in (1,2,4,5,10,13) */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!50001 DROP VIEW IF EXISTS `ch_meetingattendance`*/;
/*!50001 SET @saved_cs_client          = @@character_set_client */;
/*!50001 SET @saved_cs_results         = @@character_set_results */;
/*!50001 SET @saved_col_connection     = @@collation_connection */;
/*!50001 SET character_set_client      = utf8 */;
/*!50001 SET character_set_results     = utf8 */;
/*!50001 SET collation_connection      = utf8_general_ci */;
/*!50001 CREATE ALGORITHM=UNDEFINED */
/*!50013 SQL SECURITY DEFINER */
/*!50001 VIEW `ch_meetingattendance` AS select `t1`.`m_id` AS `m_id`,`t3`.`div_id` AS `div_id`,`t4`.`div_nm` AS `div_nm`,`t3`.`date` AS `date`,`t1`.`st_id` AS `st_id`,`t1`.`status` AS `status`,`t1`.`timestamp` AS `timestamp`,`t1`.`last_modified` AS `last_modified`,`t1`.`source` AS `source`,`t2`.`firstname` AS `firstname`,`t2`.`surname` AS `surname`,`t2`.`st_em` AS `st_em`,`t2`.`empcode` AS `empcode`,`t3`.`start_time` AS `start_time`,`t3`.`end_time` AS `end_time` from (((`attendance` `t1` join `staff` `t2`) join `meetings` `t3`) join `divisions` `t4`) where `t1`.`st_id` = `t2`.`st_id` and `t1`.`m_id` = `t3`.`m_id` and `t3`.`div_id` = `t4`.`div_id` */;
/*!50001 SET character_set_client      = @saved_cs_client */;
/*!50001 SET character_set_results     = @saved_cs_results */;
/*!50001 SET collation_connection      = @saved_col_connection */;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;
