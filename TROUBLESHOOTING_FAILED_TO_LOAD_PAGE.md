# Troubleshooting: Failed to Load Page / Access Denied

## Issue
Student dashboard document request submit returns "Access denied"

## Debug Steps

### 1. Check Browser localStorage
Open browser DevTools (F12) → Console, then run:
```js
console.log('Token:', localStorage.getItem('token'));
console.log('User:', localStorage.getItem('user'));
```

Expected output for student:
- `token`: a JWT string (starts with `eyJ...`)
- `user`: `{"id":"...","name":"Student Name","role":"student","studentId":"...",...}`

### 2. Verify JWT Token Decodes Correctly
Copy your token and paste it at [jwt.io](https://jwt.io) to check the payload contains:
```json
{
  "userId": "...",
  "role": "student",
  "studentId": "...",
  "iat": ...,
  "exp": ...
}
```

### 3. Clear and Re-login
If localStorage has stale data:
```js
localStorage.clear();
```
Then login fresh as student.

### 4. Check Server Console
Look for these logs in the terminal running the server:
- `✅ MongoDB Connected`
- `🚀 Server running on port 5000`
- After submitting document request: `✅ Document request created: ID=...`

### 5. Verify Student Database Record
The student user must have `role: 'student'` in the users collection.

