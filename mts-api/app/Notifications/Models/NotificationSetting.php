<?php

namespace App\Notifications\Models;

use Illuminate\Database\Eloquent\Model;

class NotificationSetting extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['is_enabled' => 'boolean', 'recipient_rules' => 'array'];
}
