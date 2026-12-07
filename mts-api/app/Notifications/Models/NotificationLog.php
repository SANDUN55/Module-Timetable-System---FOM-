<?php

namespace App\Notifications\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;

class NotificationLog extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['lock_token'];

    protected $casts = ['payload' => 'array', 'sent_at' => 'datetime', 'queued_at' => 'datetime',
        'last_attempt_at' => 'datetime', 'locked_at' => 'datetime', 'delivery_uncertain' => 'boolean'];

    public function recipient()
    {
        return $this->belongsTo(User::class, 'recipient_user_id');
    }
}
