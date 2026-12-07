<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

// Compatibility for historical department detail records. Scheduling uses the
// external Laboratory model; this does not create or synchronize master data.
class LocalLaboratory extends Model
{
    protected $table = 'laboratories';
    protected $guarded = ['*'];
}
