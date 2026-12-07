<?php

namespace App\Notifications\Models;

use Illuminate\Database\Eloquent\Model;

class NotificationEventRecord extends Model
{
    protected $table = 'notification_events';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    protected $casts = ['payload' => 'array', 'processed_at' => 'datetime'];
}
