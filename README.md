# OneEdu - Career Guidance Platform

A comprehensive MERN stack application that provides career guidance, job matching, resume analysis, and skill gap analysis for students and professionals.

## 🚀 Features

### Core Features
- **Career Recommendations** - Get personalized career suggestions based on your skills and interests
- **Job Matching Algorithm** - Find jobs that match your profile with intelligent scoring
- **Resume Builder** - Create and manage a structured resume
- **Skill Gap Analyzer** - Compare your skills with job requirements
- **Career Analytics Dashboard** - Track your progress with interactive charts
- **Smart Notifications** - In-app alerts and updates
- **Modern UI** - Beautiful animations and glassmorphism design

### Technical Features
- **Layered REST API** - Express controllers, routes and shared utility modules
- **Input Validation** - `express-validator` schemas on authentication, user and admin write routes
- **Role-based Access** - JWT authentication with admin-only catalogue endpoints
- **Notification Centre** - In-app notification feed backed by MongoDB
- **Responsive Design** - Mobile-first approach with dark mode
- **Modern Animations** - Framer Motion for smooth interactions

## 🛠️ Tech Stack

### Frontend
- **React 19** - Modern React with hooks
- **Vite 7** - Fast build tool and dev server
- **Tailwind CSS 4** - Utility-first CSS framework
- **Framer Motion** - Animation library
- **Recharts** - Data visualization
- **Axios** - HTTP client
- **React Router 7** - Client-side routing

### Backend
- **Node.js** - JavaScript runtime
- **Express 5** - Web framework
- **MongoDB** - NoSQL database
- **Mongoose 9** - ODM for MongoDB
- **JWT** - Authentication
- **bcryptjs** - Password hashing
- **express-validator** - Request validation
- **express-rate-limit** - Authentication rate limiting

## 📋 Prerequisites

- Node.js 20.19 or newer (required by Vite 7)
- npm 10 or newer
- MongoDB (local instance or MongoDB Atlas)

## 🚀 Quick Start

### 1. Clone and Install

```bash
# Install backend dependencies
cd backend
npm ci

# Install frontend dependencies
cd ../frontend
npm ci
```

### 2. Environment Setup

Environment files are intentionally not committed. Create them locally.

#### Backend Configuration
Create `backend/.env` with values that match your machine:
```env
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb://127.0.0.1:27017/oneedu
JWT_SECRET=replace_with_a_long_random_secret
JWT_EXPIRE=24h
FRONTEND_URL=http://localhost:5173
```
The API listens on the `PORT` defined in `backend/.env` (the project's included configuration uses `4000`).

#### Frontend Configuration
Create `frontend/.env` so the client calls the correct API:
```env
VITE_API_URL=http://127.0.0.1:4000/api
```
Keep `VITE_API_URL` aligned with the backend `PORT`. If the variable is missing, the client falls back to `http://127.0.0.1:4000/api`.

### 3. Start MongoDB

Make sure MongoDB is running on your system:
```bash
# Using MongoDB Compass or mongod
mongod
```

### 4. Seed Database (Optional)

Only run this against an empty **development** database:
```bash
cd backend
NODE_ENV=development npm run seed -- --confirm-seed
```

The catalog seeder only runs in development, requires the explicit confirmation flag, and refuses to run when catalog data already exists. It does not create or delete user accounts.

### 5. Start Development Servers

#### Terminal 1 - Backend
```bash
cd backend
npm run dev
# API runs on the PORT from backend/.env (4000 in the included configuration)
```

#### Terminal 2 - Frontend
```bash
cd frontend
npm run dev
# Vite prints the actual URL, typically http://localhost:5173
```

## 📁 Project Structure

```
oneedu/
├── backend/
│   ├── controllers/     # Route handlers
│   ├── models/          # Mongoose schemas
│   ├── routes/          # API routes
│   ├── services/        # Matching, notification and user logic
│   ├── middleware/      # Auth, validation and error handling
│   ├── utils/           # Shared helpers and data contracts
│   ├── test/            # node:test suites
│   ├── seeder.js        # Guarded development catalog seeder
│   ├── provisionAdmin.js# Guarded admin provisioning
│   └── index.js         # Server entry point
├── frontend/
│   ├── src/
│   │   ├── components/  # Reusable components
│   │   ├── pages/       # Page components
│   │   ├── context/     # React context
│   │   ├── api/         # API configuration
│   │   └── assets/      # Static assets
│   ├── public/          # Public assets
│   └── index.html       # HTML template
├── ADMIN_GUIDE.md
├── DEPLOYMENT_GUIDE.md
└── README.md
```

## 🔑 API Endpoints

### Authentication
- `POST /api/auth/register` - User registration
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get the current user (protected)

### User Management
- `GET /api/user/streams` - Get learning streams
- `GET /api/user/analytics` - Get career analytics (protected)
- `PUT /api/user/profile` - Update user profile (protected)
- `GET /api/user/role-details/:roleId` - Get role skills, courses and jobs (protected)
- `GET|POST /api/user/resume` - Read or save a resume (protected)

### Admin Catalogue (protected, admin role required)
- `GET|POST /api/admin/streams` and `PUT|DELETE /api/admin/streams/:id`
- `GET|POST /api/admin/substreams` and `PUT|DELETE /api/admin/substreams/:id`
- `GET|POST /api/admin/roles` and `PUT|DELETE /api/admin/roles/:id`
- `GET|POST /api/admin/courses` and `PUT|DELETE /api/admin/courses/:id`
- `GET|POST /api/admin/certifications` and `PUT|DELETE /api/admin/certifications/:id`
- `GET|POST /api/admin/jobs` and `PUT|DELETE /api/admin/jobs/:id`
- `GET /api/admin/catalog-audit-logs` - Catalogue change history

`DELETE` on catalogue routes deactivates the record (soft delete); it does not remove stored data.

## 🎨 Key Components

### Frontend Components
- `AnimatedCard` - Modern card with animations
- `PageTransition` - Smooth page transitions
- `NotificationCenter` - In-app notification feed
- `CatalogueManagement` - Admin catalogue editor for all catalogue entities
- `AdminDashboard` - Admin users, feedback and login-log panels

### Backend Services
- `UserService` - Registration and credential checks
- `NotificationService` - Notification handling
- `JobMatchingService` - Skill-based job match scoring

## 🚀 Deployment

### Production Build
```bash
# Frontend build
cd frontend
npm run build
```

The backend has no build step; run it with `npm start`.

### Environment Variables for Production
```env
NODE_ENV=production
PORT=4000
MONGODB_URI=your_production_mongodb_uri
JWT_SECRET=your_secure_jwt_secret
FRONTEND_URL=https://your-frontend-domain
```
Set `VITE_API_URL` in `frontend/.env.production` to the deployed API URL before building the frontend.

Admin accounts must be provisioned separately; see `ADMIN_GUIDE.md`.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License.

## 👥 Team

Built as a university project expo submission with modern web technologies.
