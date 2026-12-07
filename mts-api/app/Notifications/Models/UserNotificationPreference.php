<?php

namespace App\Notifications\Models;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;

class UserNotificationPreference extends Model
{
    protected $guarded = ['id'];

    protected $casts = ['is_enabled' => 'boolean'];

    public function user()
    {
        return $this->belongsTo(User::class);
    }
}
