@extends('emails.layout')
@section('content')
<h1 style="margin:0 0 22px;color:#7A0019;font-size:23px;line-height:1.4;">{{ $content['heading'] }}</h1>
<div style="font-size:14px;line-height:1.8;overflow-wrap:anywhere;">{!! nl2br(e($content['body'])) !!}</div>
@if(!empty($variables['action_url']))
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:26px;"><tr><td style="border-radius:7px;background:#7A0019;"><a href="{{ $variables['action_url'] }}" style="display:inline-block;padding:13px 22px;color:#ffffff;text-decoration:none;font-size:14px;font-weight:bold;">Open MTS</a></td></tr></table>
<p style="margin:16px 0 0;color:#64748b;font-size:11px;word-break:break-all;">{{ $variables['action_url'] }}</p>
@endif
@endsection
