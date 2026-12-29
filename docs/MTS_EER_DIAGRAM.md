# MTS Entity–Relationship Diagram (EER)

This diagram is based on the repository migrations and current application code. It shows the primary MTS database, plus separate external-system boundaries. It is a logical overview: not every audit column or every Laravel permission morph column is drawn.

```mermaid
erDiagram
    DEPARTMENTS {
        bigint id PK
        string code UK
        string name
        boolean is_active
    }
    STAFF {
        bigint id PK
        bigint department_id FK
        string staff_code UK
        string source_id
        string designation
        boolean is_active
    }
    USERS {
        bigint id PK
        bigint staff_id FK_UQ
        bigint role_id FK
        string username UK
        string email UK
        string user_auth
        boolean is_active
    }
    ROLES {
        bigint id PK
        string name UK
        string guard_name
    }
    PERMISSIONS {
        bigint id PK
        string name UK
        string guard_name
    }
    MODEL_HAS_ROLES {
        bigint role_id PK_FK
        bigint model_id PK
        string model_type PK
    }
    ROLE_HAS_PERMISSIONS {
        bigint permission_id PK_FK
        bigint role_id PK_FK
    }
    MODEL_HAS_PERMISSIONS {
        bigint permission_id PK_FK
        bigint model_id PK
        string model_type PK
    }
    PERSONAL_ACCESS_TOKENS {
        bigint id PK
        string tokenable_type
        bigint tokenable_id
        string token UK
    }
    PHASES {
        bigint id PK
        string code UK
        string name
    }
    STRANDS {
        bigint id PK
        string code UK
        string name
    }
    MODULES {
        bigint id PK
        bigint phase_id FK
        bigint strand_id FK
        string code UK
        string name
    }
    BATCHES {
        bigint id PK
        string code UK
        string academic_year
        boolean is_active
    }
    BATCH_MODULE {
        bigint id PK
        bigint batch_id FK
        bigint module_id FK
        bigint chair_id FK
        bigint co_chair_id FK
        bigint second_manager_id FK
        string status
    }
    ACTIVITY_TYPES {
        bigint id PK
        string code UK
        string name
        boolean requires_lecturer
    }
    LABORATORIES_LOCAL_LEGACY {
        bigint id PK
        bigint department_id FK
        string code UK
        string name
    }
    CLASSES {
        bigint id PK
        bigint batch_module_id FK
        bigint activity_type_id FK
        bigint laboratory_id
        date class_date
        time start_time
        time end_time
        string status
        string lab_class_reference
        timestamp deleted_at
    }
    CLASS_STAFF {
        bigint id PK
        bigint class_id FK
        bigint staff_id FK
        boolean is_primary
    }
    CLASS_HISTORIES {
        bigint id PK
        bigint class_id FK
        bigint changed_by FK
        string action
        json old_values
        json new_values
    }
    CLASS_RESCHEDULE_REQUESTS {
        bigint id PK
        bigint class_id FK
        bigint requested_by FK
        bigint reviewed_by FK
        json original
        json proposed
        string status
    }
    BATCH_REPRESENTATIVES {
        bigint id PK
        bigint batch_id FK
        bigint user_id FK_UQ
        string student_id UK
        string name
    }
    BATCH_MODULE_REPRESENTATIVE {
        bigint id PK
        bigint batch_module_id FK
        bigint batch_representative_id FK
    }
    CLASS_ATTENDANCE_REPORTS {
        bigint id PK
        bigint class_id FK
        bigint representative_id FK
        bigint reported_by FK
        boolean was_held
    }
    LAB_RESERVATIONS_LOCAL_LEGACY {
        bigint id PK
        bigint laboratory_id FK
        bigint class_id FK
        bigint reserved_by FK
        date reservation_date
        string status
    }
    HOLIDAYS {
        bigint id PK
        date holiday_date
        string type
        string google_event_id
    }
    HOLIDAY_SYNC_STATES {
        string calendar_id PK
        timestamp last_success_at
        json available_years
    }
    USER_PREFERENCES {
        bigint id PK
        bigint user_id FK
        string key
        string value
    }
    MANUAL_TEACHING_HOURS {
        bigint id PK
        bigint staff_id FK
        bigint module_id FK
        bigint batch_id FK
        bigint confirmed_by FK
        bigint created_by FK
        string programme
        unsigned minutes
    }
    DEGREE_PROGRAMS {
        bigint id PK
        string code UK
        string name
        boolean is_mbbs
    }
    PROGRAM_MODULES {
        bigint id PK
        bigint degree_program_id FK
        string module_code
        string module_name
    }
    PROGRAM_BATCHES {
        bigint id PK
        bigint degree_program_id FK
        string batch_code
        string academic_year
    }
    PROGRAM_USER_ASSIGNMENTS {
        bigint id PK
        bigint degree_program_id FK
        bigint user_id FK
        bigint role_id FK
        bigint assigned_by FK
        string role_type
    }
    EXTERNAL_TEACHING_SESSIONS {
        bigint id PK
        bigint degree_program_id FK
        bigint program_module_id FK
        bigint program_batch_id FK
        bigint activity_type_id FK
        bigint created_by FK
        bigint approved_by FK
        string status
        unsigned revision
    }
    EXTERNAL_SESSION_LECTURERS {
        bigint id PK
        bigint external_teaching_session_id FK
        bigint staff_id FK
        bigint verified_by FK
        unsigned credited_minutes
        string verification_status
    }
    TEACHING_APPROVAL_LOGS {
        bigint id PK
        bigint external_teaching_session_id FK
        bigint performed_by FK
        string action
        unsigned revision
    }
    NOTIFICATION_SETTINGS {
        bigint id PK
        string event_key UK
        boolean is_enabled
    }
    NOTIFICATION_TEMPLATES {
        bigint id PK
        string event_key UK
        string subject
        text body
    }
    USER_NOTIFICATION_PREFERENCES {
        bigint id PK
        bigint user_id FK
        string event_key
        boolean is_enabled
    }
    NOTIFICATION_EVENTS {
        string id PK
        string event_key
        string related_type
        bigint related_id
        json payload
    }
    NOTIFICATION_LOGS {
        bigint id PK
        bigint recipient_user_id FK
        string notification_event_id
        string status
        unsigned attempt_count
    }
    JOBS {
        bigint id PK
        string queue
        longtext payload
    }
    FAILED_JOBS {
        bigint id PK
        string uuid UK
        string queue
        longtext exception
    }

    DEPARTMENTS ||--o{ STAFF : has
    DEPARTMENTS ||--o{ LABORATORIES_LOCAL_LEGACY : legacy_catalogue
    STAFF o|--o| USERS : linked_account
    USERS }o--o| ROLES : primary_role
    USERS ||--o{ MODEL_HAS_ROLES : assigned_roles
    ROLES ||--o{ MODEL_HAS_ROLES : role_assignment
    ROLES ||--o{ ROLE_HAS_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_HAS_PERMISSIONS : included_in
    PERMISSIONS ||--o{ MODEL_HAS_PERMISSIONS : direct_grant
    USERS ||--o{ PERSONAL_ACCESS_TOKENS : authenticates_with
    PHASES o|--o{ MODULES : classifies
    STRANDS o|--o{ MODULES : classifies
    BATCHES ||--o{ BATCH_MODULE : schedules
    MODULES ||--o{ BATCH_MODULE : assigned_to_batch
    STAFF o|--o{ BATCH_MODULE : chairs_or_manages
    BATCH_MODULE ||--o{ CLASSES : contains
    ACTIVITY_TYPES ||--o{ CLASSES : categorizes
    LABORATORIES_LOCAL_LEGACY o|--o{ CLASSES : legacy_fk
    CLASSES ||--o{ CLASS_STAFF : assignments
    STAFF ||--o{ CLASS_STAFF : teaches
    CLASSES ||--o{ CLASS_HISTORIES : change_history
    USERS o|--o{ CLASS_HISTORIES : changed_by
    CLASSES ||--o{ CLASS_RESCHEDULE_REQUESTS : reschedule_requests
    USERS ||--o{ CLASS_RESCHEDULE_REQUESTS : requests_or_reviews
    BATCHES ||--o{ BATCH_REPRESENTATIVES : has
    USERS o|--o| BATCH_REPRESENTATIVES : representative_account
    BATCH_MODULE ||--o{ BATCH_MODULE_REPRESENTATIVE : assigned_reps
    BATCH_REPRESENTATIVES ||--o{ BATCH_MODULE_REPRESENTATIVE : module_assignments
    CLASSES ||--o{ CLASS_ATTENDANCE_REPORTS : attendance
    BATCH_REPRESENTATIVES ||--o{ CLASS_ATTENDANCE_REPORTS : submits
    USERS ||--o{ CLASS_ATTENDANCE_REPORTS : reported_by
    LABORATORIES_LOCAL_LEGACY ||--o{ LAB_RESERVATIONS_LOCAL_LEGACY : legacy_reservations
    CLASSES o|--o{ LAB_RESERVATIONS_LOCAL_LEGACY : legacy_class_link
    USERS o|--o{ LAB_RESERVATIONS_LOCAL_LEGACY : legacy_reserved_by
    HOLIDAYS ||--o{ HOLIDAY_SYNC_STATES : sync_state_not_fk
    USERS ||--o{ USER_PREFERENCES : stores
    STAFF ||--o{ MANUAL_TEACHING_HOURS : credited_staff
    MODULES o|--o{ MANUAL_TEACHING_HOURS : optional_module
    BATCHES o|--o{ MANUAL_TEACHING_HOURS : optional_batch
    USERS ||--o{ MANUAL_TEACHING_HOURS : confirms_or_authors
    DEGREE_PROGRAMS ||--o{ PROGRAM_MODULES : defines
    DEGREE_PROGRAMS ||--o{ PROGRAM_BATCHES : defines
    DEGREE_PROGRAMS ||--o{ PROGRAM_USER_ASSIGNMENTS : assigns_responsibility
    USERS ||--o{ PROGRAM_USER_ASSIGNMENTS : programme_account
    ROLES ||--o{ PROGRAM_USER_ASSIGNMENTS : scope_role
    DEGREE_PROGRAMS ||--o{ EXTERNAL_TEACHING_SESSIONS : records
    PROGRAM_MODULES ||--o{ EXTERNAL_TEACHING_SESSIONS : module
    PROGRAM_BATCHES ||--o{ EXTERNAL_TEACHING_SESSIONS : cohort
    ACTIVITY_TYPES ||--o{ EXTERNAL_TEACHING_SESSIONS : activity
    EXTERNAL_TEACHING_SESSIONS ||--o{ EXTERNAL_SESSION_LECTURERS : allocations
    STAFF ||--o{ EXTERNAL_SESSION_LECTURERS : lecturer
    EXTERNAL_TEACHING_SESSIONS ||--o{ TEACHING_APPROVAL_LOGS : audit
    USERS ||--o{ TEACHING_APPROVAL_LOGS : performs
    USERS ||--o{ USER_NOTIFICATION_PREFERENCES : configures
    USERS o|--o{ NOTIFICATION_LOGS : receives
    NOTIFICATION_EVENTS o|--o{ NOTIFICATION_LOGS : delivery_attempts
    NOTIFICATION_SETTINGS ||--o{ NOTIFICATION_EVENTS : event_type_not_fk
    NOTIFICATION_TEMPLATES ||--o{ NOTIFICATION_EVENTS : template_key_not_fk
```

## Reading the diagram

- `PK` is a primary key; `FK` is a foreign key; `UK` is a unique key. `o|` denotes optional one, `||` exactly one, and `{` many.
- `MODEL_HAS_ROLES` and `MODEL_HAS_PERMISSIONS` are polymorphic Laravel/Spatie pivot tables. The `model_type` value identifies the model; the model ID is not a normal FK to `users`.
- The role assignment model supports multiple roles. `users.role_id` remains the legacy/primary role reference; `model_has_roles` stores additional assignments.
- The diagram uses a logical `USERS.role_id` relationship to `ROLES`; the exact FK shape is maintained by migrations and legacy compatibility code.
- Some relationship labels share a table that has multiple user FKs (for example request author/reviewer or manual-hour author/approver).
- `notification_events.related_type/related_id` is a polymorphic logical link and is not a conventional FK. Settings/templates associate by `event_key`, not database foreign keys.
- `HOLIDAY_SYNC_STATES` is keyed by external calendar ID. It has no row-level FK to individual holiday dates; the drawn association is only thematic and is labeled `not_fk`.
- `LABORATORIES_LOCAL_LEGACY` and `LAB_RESERVATIONS_LOCAL_LEGACY` exist in the primary schema for compatibility/history. Current class reservation coordination uses the separate external lab catalogue and shared `reserve` table.

## External-system boundary (not part of the primary MTS ERD)

```mermaid
flowchart LR
    MTS[ MTS Laravel application ]
    PRIMARY[(Primary MTS MySQL)]
    STAFFDB[(Existing Staff Med directory DB)]
    LABDB[(Existing laboratory DB)]
    LABMASTER[lab catalogue]
    RESERVE[reserve shared reservations]
    LDAP[LDAP or configured HTTP identity provider]
    GOOGLE[Public Google holiday calendar]
    MAIL[SMTP / configured mail transport]
    MTS <--> PRIMARY
    MTS --> STAFFDB
    MTS --> LABMASTER
    MTS <--> RESERVE
    MTS --> LDAP
    GOOGLE --> MTS
    MTS --> MAIL
```

The primary operational schema can vary by deployment. Consult the target database and migration status before treating this logical diagram as a physical, installation-specific schema.
