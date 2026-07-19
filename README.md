# Smart Code Tutor - Backend API

Express.js backend for the Smart Code Tutor application.

## Features

- JWT Authentication with Supabase
- Code analysis with Google Gemini & OpenAI
- File upload support
- Chat history management
- Dashboard analytics
- Rate limiting & security middleware

## Setup

1. Install dependencies:
```bash
npm install
```

2. Configure environment variables:
```bash
cp .env.example .env
# Edit .env with your credentials
```

3. Run database migrations in Supabase (see `../docs/schema.sql`)

4. Start development server:
```bash
npm run dev
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| PORT | Server port (default: 5000) |
| NODE_ENV | Environment (development/production) |
| SUPABASE_URL | Supabase project URL |
| SUPABASE_ANON_KEY | Supabase anonymous key |
| SUPABASE_SERVICE_ROLE_KEY | Supabase service role key |
| JWT_SECRET | JWT signing secret (min 32 chars) |
| JWT_EXPIRES_IN | Token expiration (default: 7d) |
| GEMINI_API_KEY | Google Gemini API key |
| OPENAI_API_KEY | OpenAI API key |
| CLIENT_URL | Frontend URL for CORS |
| MAX_FILE_SIZE | Max upload size in bytes (default: 10MB) |

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `POST /api/auth/logout` - Logout user
- `POST /api/auth/reset-password` - Request password reset
- `GET /api/auth/profile` - Get user profile
- `PUT /api/auth/profile` - Update profile
- `PUT /api/auth/change-password` - Change password

### Code Analysis
- `POST /api/analyze` - Analyze code snippet
- `POST /api/upload` - Upload code file
- `GET /api/analyze/:id` - Get analysis by ID
- `DELETE /api/analyze/:id` - Delete analysis

### Chat
- `POST /api/chat` - Send chat message
- `GET /api/chat/:analysisId` - Get chat history
- `DELETE /api/chat/:analysisId` - Delete chat history

### History
- `GET /api/history` - Get user's analysis history
- `GET /api/history/search` - Search analyses
- `GET /api/history/filter` - Filter analyses
- `GET /api/history/languages` - Get language statistics

### Profile
- `GET /api/profile/dashboard` - Get dashboard data
- `GET /api/profile` - Get profile
- `PUT /api/profile` - Update profile
- `DELETE /api/profile` - Delete account

## Project Structure

```
src/
├── config/         # Configuration files
├── middleware/     # Express middleware
├── controllers/    # Route controllers
├── routes/         # Route definitions
├── services/       # Business logic & AI services
├── utils/          # Utility functions
├── app.js          # Express app setup
└── server.js       # Entry point
```

## AI Integration

The backend supports both Google Gemini and OpenAI APIs. Configure at least one API key in environment variables. The system will automatically fallback if one provider fails.

## Database

Uses Supabase (PostgreSQL) with Row Level Security. Run the schema in `../docs/schema.sql` to set up tables and policies.

## Deployment

1. Build: `npm run build`
2. Start: `npm start`
3. Ensure environment variables are set in production
4. Use a process manager like PM2 for production