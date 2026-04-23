// ─────────────────────────────────────────────────────────────────────────────
//  ngo_server.js  —  NexusKind NGO Dashboard Backend
//  Port:  5002  (set NGO_PORT in .env to override)
//  Needs: server.js running on 5001 for auth
//
//  Routes:
//    GET    /api/ngo/health
//    GET    /api/ngo/profile
//    PUT    /api/ngo/profile
//    GET    /api/ngo/tasks
//    POST   /api/ngo/tasks
//    PUT    /api/ngo/tasks/:id
//    PATCH  /api/ngo/tasks/:id
//    DELETE /api/ngo/tasks/:id
// ─────────────────────────────────────────────────────────────────────────────

const express  = require('express');
const mongoose = require('mongoose');
const jwt      = require('jsonwebtoken');
const cors     = require('cors');
require('dotenv').config();

const app = express();

app.use(express.json());
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// ── MongoDB ───────────────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('NGO Server: MongoDB connected'))
    .catch(err => console.error('NGO Server: MongoDB error:', err));

// ── NGO Schema — mirrors server.js exactly, same collection ──────────────────
const ngoSchema = new mongoose.Schema({
    organizationName:   { type: String },
    organizationType:   { type: String },
    registrationNumber: { type: String },
    bio:                { type: String },
    username:           { type: String },
    password:           { type: String },
    email:              { type: String },
    phone:              { type: String },
    pointOfContact:     { type: String },
    role:               { type: String },
    address:            { type: String },
    latitude:           { type: String },
    longitude:          { type: String },
    operatingRadius:    { type: Number },
    requiredSkills:     { type: String },
    volunteerCapacity:  { type: Number },
    resourcesProvided:  { type: String },
    taxExempt:          { type: Boolean },
    website:            { type: String },
    instagram:          { type: String },
    certificateFile:    { type: String },
    createdAt:          { type: Date },
    lastLogin:          { type: Date }
}, { collection: 'ngos' });

const NGO = mongoose.models.NGO || mongoose.model('NGO', ngoSchema);

// ── Task Schema ───────────────────────────────────────────────────────────────
const taskSchema = new mongoose.Schema({
    ngoId:            { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    title:            { type: String, required: true, trim: true },
    category:         { type: String, trim: true, default: 'General' },
    description:      { type: String, trim: true, default: '' },
    priority:         { type: String, enum: ['high', 'med', 'low'], default: 'med' },
    status:           { type: String, enum: ['pending', 'ongoing', 'completed'], default: 'pending' },
    location:         { type: String, trim: true, default: '' },
    deadline:         { type: String, default: '' },
    volunteersNeeded: { type: Number, default: 0 },
    assignedTo:       { type: Number, default: 0 },
    skills:           { type: String, trim: true, default: '' },
    notes:            { type: String, trim: true, default: '' },
    createdAt:        { type: Date, default: Date.now }
});

const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);

// ── User Schema — same collection as server.js ───────────────────────────────
const userSchema = new mongoose.Schema({
    username:             String,
    password:             String,
    secretQuestion:       String,
    secretAnswer:         String,
    fullName:             String,
    age:                  Number,
    email:                String,
    phone:                String,
    location:             String,
    profession:           String,
    timeAvailablePerWeek: Number,
    experienceLevel:      String,
    skills:               String,
    role:                 String,
    createdAt:            Date,
    lastLogin:            Date
}, { collection: 'users' });

const User = mongoose.models.User || mongoose.model('User', userSchema);

// ── JWT helpers ───────────────────────────────────────────────────────────────
const JWT_SECRET = process.env.JWT_SECRET || 'change-this-in-production';

// NGO-only middleware
function authenticateNGO(req, res, next) {
    const token = (req.headers['authorization'] || '').split(' ')[1];
    if (!token) return res.status(401).json({ message: 'Access token required' });
    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err)                    return res.status(403).json({ message: 'Invalid or expired token' });
        if (decoded.role !== 'ngo') return res.status(403).json({ message: 'NGO access only' });
        req.ngoId = decoded.id;
        next();
    });
}

// User-only middleware
function authenticateUser(req, res, next) {
    const token = (req.headers['authorization'] || '').split(' ')[1];
    if (!token) return res.status(401).json({ message: 'Access token required' });
    jwt.verify(token, JWT_SECRET, (err, decoded) => {
        if (err)                     return res.status(403).json({ message: 'Invalid or expired token' });
        if (decoded.role !== 'user') return res.status(403).json({ message: 'User access only' });
        req.userId = decoded.id;
        next();
    });
}

// ── Helper ────────────────────────────────────────────────────────────────────
function serializeTask(t) {
    const obj = t.toObject ? t.toObject() : t;
    return { ...obj, id: obj._id.toString() };
}

// ─────────────────────────────────────────────────────────────────────────────
//  HEALTH
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/ngo/health', (req, res) =>
    res.json({ status: 'OK', server: 'ngo_server', port: process.env.NGO_PORT || 5002 }));

// ─────────────────────────────────────────────────────────────────────────────
//  PROFILE
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/ngo/profile
app.get('/api/ngo/profile', authenticateNGO, async (req, res) => {
    try {
        const ngo = await NGO.findById(req.ngoId).select('-password');
        if (!ngo) return res.status(404).json({ message: 'NGO not found' });
        res.json({ ngo });
    } catch (err) {
        res.status(500).json({ message: 'Error fetching profile', error: err.message });
    }
});

// PUT /api/ngo/profile
app.put('/api/ngo/profile', authenticateNGO, async (req, res) => {
    try {
        const forbidden = ['password', 'username', 'role', '_id'];
        const update    = Object.fromEntries(
            Object.entries(req.body).filter(([k]) => !forbidden.includes(k))
        );
        const ngo = await NGO.findByIdAndUpdate(
            req.ngoId, update, { new: true, runValidators: false }
        ).select('-password');
        if (!ngo) return res.status(404).json({ message: 'NGO not found' });
        res.json({ message: 'Profile updated', ngo });
    } catch (err) {
        res.status(500).json({ message: 'Error updating profile', error: err.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
//  TASKS — full CRUD, scoped to the authenticated NGO only
// ─────────────────────────────────────────────────────────────────────────────

// GET /api/ngo/tasks
app.get('/api/ngo/tasks', authenticateNGO, async (req, res) => {
    try {
        const tasks = await Task.find({ ngoId: req.ngoId }).sort({ createdAt: -1 });
        res.json(tasks.map(serializeTask));
    } catch (err) {
        res.status(500).json({ message: 'Error fetching tasks', error: err.message });
    }
});

// POST /api/ngo/tasks
app.post('/api/ngo/tasks', authenticateNGO, async (req, res) => {
    try {
        const { title, category, description, priority, status,
                location, deadline, volunteersNeeded, skills, notes } = req.body;

        if (!title) return res.status(400).json({ message: 'Title is required' });

        const task = await Task.create({
            ngoId:            req.ngoId,
            title:            title.trim(),
            category:         category         || 'General',
            description:      description      || '',
            priority:         priority         || 'med',
            status:           status           || 'pending',
            location:         location         || '',
            deadline:         deadline         || '',
            volunteersNeeded: parseInt(volunteersNeeded) || 0,
            assignedTo:       0,
            skills:           skills           || '',
            notes:            notes            || ''
        });

        res.status(201).json(serializeTask(task));
    } catch (err) {
        res.status(500).json({ message: 'Error creating task', error: err.message });
    }
});

// PUT /api/ngo/tasks/:id
app.put('/api/ngo/tasks/:id', authenticateNGO, async (req, res) => {
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, ngoId: req.ngoId },
            { $set: req.body },
            { new: true, runValidators: false }
        );
        if (!task) return res.status(404).json({ message: 'Task not found' });
        res.json(serializeTask(task));
    } catch (err) {
        res.status(500).json({ message: 'Error updating task', error: err.message });
    }
});

// PATCH /api/ngo/tasks/:id
app.patch('/api/ngo/tasks/:id', authenticateNGO, async (req, res) => {
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, ngoId: req.ngoId },
            { $set: req.body },
            { new: true }
        );
        if (!task) return res.status(404).json({ message: 'Task not found' });
        res.json(serializeTask(task));
    } catch (err) {
        res.status(500).json({ message: 'Error patching task', error: err.message });
    }
});

// DELETE /api/ngo/tasks/:id
app.delete('/api/ngo/tasks/:id', authenticateNGO, async (req, res) => {
    try {
        const result = await Task.findOneAndDelete({ _id: req.params.id, ngoId: req.ngoId });
        if (!result) return res.status(404).json({ message: 'Task not found' });
        res.json({ message: 'Task deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: 'Error deleting task', error: err.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
//  USER PROFILE  —  full user data from DB (all signup fields)
//  GET /api/user/profile
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/user/profile', authenticateUser, async (req, res) => {
    try {
        const user = await User.findById(req.userId).select('-password -secretAnswer');
        if (!user) return res.status(404).json({ message: 'User not found' });
        res.json({ user });
    } catch (err) {
        res.status(500).json({ message: 'Error fetching user profile', error: err.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
//  PUBLIC TASK FEED  —  all pending/ongoing tasks from ALL NGOs
//  Used by the user dashboard task feed
//  GET /api/tasks/public
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/tasks/public', async (req, res) => {   // No auth — public endpoint for user dashboard
    try {
        // All tasks that are still open
        const tasks = await Task.find({
            status: { $in: ['pending', 'ongoing'] }
        }).sort({ createdAt: -1 });

        if (!tasks.length) return res.json([]);

        // Get unique NGO IDs from those tasks
        const ngoIds = [...new Set(tasks.map(t => t.ngoId.toString()))];

        // Fetch those NGOs in one query to get their names
        const ngos = await NGO.find({ _id: { $in: ngoIds } })
            .select('_id organizationName organizationType');

        // Build lookup map: ngoId string → NGO doc
        const ngoMap = {};
        ngos.forEach(n => { ngoMap[n._id.toString()] = n; });

        // Attach NGO info to each task and return
        const enriched = tasks.map(t => {
            const obj = t.toObject();
            const ngo = ngoMap[t.ngoId.toString()];
            return {
                ...obj,
                id:      obj._id.toString(),
                ngoName: ngo?.organizationName || 'Unknown NGO',
                ngoType: ngo?.organizationType || '',
                ngoInit: (ngo?.organizationName || 'UK')
                            .split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
            };
        });

        res.json(enriched);
    } catch (err) {
        res.status(500).json({ message: 'Error fetching public tasks', error: err.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
//  PUBLIC SINGLE TASK  —  full detail for one task by ID (no auth required)
//  Used by user_task_detail.html
//  GET /api/tasks/public/:id
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/tasks/public/:id', async (req, res) => {
    try {
        const task = await Task.findById(req.params.id);
        if (!task) return res.status(404).json({ message: 'Task not found' });

        const ngo = await NGO.findById(task.ngoId).select('organizationName organizationType address website instagram volunteerCapacity');

        const obj = task.toObject();
        const enriched = {
            ...obj,
            id:               obj._id.toString(),
            ngoName:          ngo?.organizationName || 'Unknown NGO',
            ngoType:          ngo?.organizationType || '',
            ngoAddress:       ngo?.address          || '',
            ngoWebsite:       ngo?.website          || '',
            ngoInstagram:     ngo?.instagram        || '',
            ngoCapacity:      ngo?.volunteerCapacity || 0,
            ngoInit: (ngo?.organizationName || 'NK')
                        .split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
        };

        res.json(enriched);
    } catch (err) {
        res.status(500).json({ message: 'Error fetching task', error: err.message });
    }
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ message: 'Something went wrong', error: err.message });
});

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.NGO_PORT || 5002;
app.listen(PORT, () => {
    console.log(`✅  NGO Server  →  http://localhost:${PORT}`);
    console.log(`   GET    /api/ngo/profile`);
    console.log(`   GET    /api/ngo/tasks`);
    console.log(`   POST   /api/ngo/tasks`);
    console.log(`   PUT    /api/ngo/tasks/:id`);
    console.log(`   PATCH  /api/ngo/tasks/:id`);
    console.log(`   DELETE /api/ngo/tasks/:id`);
    console.log(`   GET    /api/user/profile`);
    console.log(`   GET    /api/tasks/public`);
    console.log(`   GET    /api/tasks/public/:id`);
});