<?php

namespace App\Notifications\Mail;

use Illuminate\Mail\Mailable;

class MTSNotificationMail extends Mailable
{
    public function __construct(public array $content, public array $variables, public string $deliveryKey) {}

    public function build()
    {
        $host = parse_url(config('notifications.application_url'), PHP_URL_HOST) ?: 'mts.local';

        return $this->subject($this->content['subject'])
            ->view('emails.notification', ['content' => $this->content, 'variables' => $this->variables])
            ->withSymfonyMessage(function ($message) use ($host) {
                $message->getHeaders()->remove('Message-ID');
                $message->getHeaders()->addIdHeader('Message-ID', $this->deliveryKey.'@'.$host);
            });
    }
}
