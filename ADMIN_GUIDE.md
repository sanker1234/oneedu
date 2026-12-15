# OneEdu Admin Guide

## Admin Account Provisioning

Admin accounts are **not** created by the catalog seeder or by public registration. Provision one through the guarded backend process:

```bash
cd backend
ONEEDU_ALLOW_ADMIN_PROVISIONING=true \
ONEEDU_ADMIN_NAME="OneEdu Admin" \
ONEEDU_ADMIN_EMAIL="<private admin email>" \
ONEEDU_ADMIN_PASSWORD="<private strong password>" \
node provisionAdmin.js --confirm-admin
```

Notes:

- `ONEEDU_ALLOW_ADMIN_PROVISIONING` must be exactly `true`.
- The `--confirm-admin` flag is mandatory.
- The process refuses to overwrite an existing account.
- Keep credentials out of source code, committed files, and shared documentation.
- See `backend/README.md` for the full provisioning rules.

## How to Access the Admin Dashboard

1. **Start the backend:**
   ```bash
   cd backend
   npm run dev
   ```
   The API listens on the `PORT` in `backend/.env` (the included configuration uses `4000`).

2. **Start the frontend:**
   ```bash
   cd frontend
   npm run dev
   ```
   Vite prints the actual URL, typically `http://localhost:5173`.

3. **Log in** at `/login` with the provisioned admin account. Admin users are redirected to `/admin` automatically.

4. **From the navbar**, an **Admin** link is shown to logged-in admins.

Make sure `VITE_API_URL` in `frontend/.env` points at the backend API, for example `http://127.0.0.1:4000/api`.

## Admin Dashboard Features

The dashboard has four tabs:

- **Catalogue** (default)
- **Users**
- **Feedback**
- **Login Logs**

### 1. Catalogue Management

The catalogue tab manages the full learning and opportunity hierarchy:

| Section | Purpose |
| --- | --- |
| Branches | Top-level streams such as Computer Science |
| Specializations | Sub-domains within a branch, with associated skills |
| Career Roles | Roles within a specialization, including required and preferred skills |
| Courses & Resources | Learning resources linked to branches, specializations and roles |
| Certifications | Credentials linked to specializations and roles |
| Jobs | Job listings linked to a career role |
| Change Log | Read-only audit trail of catalogue changes |

Each section supports search, status filtering (Active / Inactive / All), pagination, and an **Add** button. The editor is a modal form; the same form is used for editing.

#### Creating a record

1. Select the section.
2. Click **Add &lt;entity&gt;**.
3. Fill the required fields.
4. Click **Create record**.

#### Editing a record

1. Click the pencil icon on the row.
2. Change the fields.
3. Click **Save changes**.

Specializations load their existing skills into the **Specialization skills** field. Editing only the description no longer clears those skills.

#### Deactivating and reactivating

- The trash icon **deactivates** a record; it does **not** permanently delete it. Student progress and applications are retained.
- Deactivated records disappear from active lists and from most user-facing pages.
- There is no separate Reactivate button. To reactivate, filter the section to **Inactive**, click the row's edit (pencil) action, tick **Active** in the editor, and save.
- The Change Log records who performed each create, update, or deactivation and when.

#### Important course fields

- **Primary skill** is required and is the authoritative skill for the course. Editing it saves exactly that value.
- **Skills covered** is a comma-separated list of every skill the course teaches.
- Changing the skills-covered list updates only that list. It does not silently overwrite an explicit Primary skill.
- If Primary skill is left blank, the first skills-covered entry is used as a fallback.
- **Provider** and **Course URL** are required, and the URL must start with `http://` or `https://`.
- Course relationships to Branch, Specialization, and Role are optional, but selecting the correct hierarchy improves discovery and matching.

#### Other field notes

- **Specializations:** parent branch and name are required.
- **Roles:** required and preferred skills use `Name|weight|importance`, for example `Python|1|critical, SQL|0.8|high`. Weight must be between `0` and `1`; importance is `low`, `medium`, `high`, or `critical`.
- **Certifications:** name and issuing organization are required; a specialization is required.
- **Jobs:** company, title, and career role are required. Do not guess requirements — leave unknown values blank.

### 2. Users

Shows registered users, their role and selected branch, plus summary statistics (total, regular, admins, joined today, joined this week). Read-only.

### 3. Feedback

Shows user feedback with ratings and comments. Read-only.

### 4. Login Logs

Shows authentication events (successful and failed logins, registrations) with timestamps and request metadata. Individual logs can be deleted from this panel.

## Course Tracking (User Feature)

On the **Role Details** page:

1. Users see the courses associated with that role.
2. Each course has a progress control (0–100%).
3. Users can update progress or mark a course complete.
4. Progress is saved to the user's account.

## Troubleshooting

### Can't log in as admin?

- There are no default admin credentials. Provision the account with `provisionAdmin.js` as shown above.
- Confirm the account's `role` is `admin`.
- Confirm the backend is running on the port defined in `backend/.env`.
- If the frontend shows API/network errors, check that `VITE_API_URL` matches the backend URL.
- The backend allows only 20 authentication requests per IP per 15 minutes; wait before retrying repeatedly.

### Admin link is missing

- The logged-in account is not an admin, or the session is stale. Log out, confirm the database role, and log in again.

### Courses are not showing for users

- Confirm the course is **Active**.
- Confirm it is linked to the intended role (or that its primary skill matches the role skills).
- Confirm the role's specialization and branch are active.

### Changes are not visible immediately

- The catalogue lists refresh after each save. If a change still looks missing, check the status filter and pagination, then reload the page.

### Course tracking is not working

- The user must be logged in and viewing a Role Details page.
- The backend must be running and connected to MongoDB.

## Support

If you encounter an issue:

1. Check the browser console for errors (F12).
2. Check the backend terminal for server errors.
3. Confirm MongoDB is running.
4. Confirm both the backend and frontend are started and pointing at each other.
