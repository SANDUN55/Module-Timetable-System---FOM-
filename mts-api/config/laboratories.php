<?php

return [
    // The supplied legacy database calls its master table "lab", not "labs".
    'table' => env('LAB_MASTER_TABLE', 'lab'),
    'legacy_reservations_table' => env('LAB_LEGACY_RESERVATIONS_TABLE', 'reserve'),
    'legacy_programme' => (int) env('LAB_LEGACY_PROGRAMME', 1), // labs.pos: M.B.B.S.
    // Explicit catalogue mappings; unrelated MTS IDs must never be copied here.
    // Unmapped modules use the selected laboratory's owning department.
    'legacy_department_map' => [
        'ALIM2' => 30, 'ALNU1' => 27, 'BLIS1' => 19,
        'BLIS2' => 31, 'CARE1' => 28, 'CARE2' => 38,
    ],
];
