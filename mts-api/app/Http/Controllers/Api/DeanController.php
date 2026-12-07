<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\DeanAssignment;
use Illuminate\Http\Request;

class DeanController extends Controller
{
    public function index()
    {
        return response()->json(['data' => DeanAssignment::current()->with(['staff', 'role', 'roles'])->first()]);
    }

    public function store(Request $request, DeanAssignment $service)
    {
        $data = $request->validate(['user_id' => 'required|integer|exists:users,id']);
        return response()->json(['data' => $service->change($request->user(), (int) $data['user_id'], null, false), 'message' => 'Dean assigned.'], 201);
    }

    public function update(Request $request, DeanAssignment $service)
    {
        $data = $request->validate(['user_id' => 'required|integer|exists:users,id', 'current_user_id' => 'required|integer']);
        return response()->json(['data' => $service->change($request->user(), (int) $data['user_id'], (int) $data['current_user_id'], true), 'message' => 'Dean replaced.']);
    }

    public function destroy(Request $request, DeanAssignment $service)
    {
        $data = $request->validate(['current_user_id' => 'required|integer']);
        $service->change($request->user(), null, (int) $data['current_user_id'], true);
        return response()->json(['data' => null, 'message' => 'Dean assignment removed.']);
    }
}
