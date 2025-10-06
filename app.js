require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const session = require('express-session');
const { OpenAI } = require('openai');
const AIAgent = require('./ai_agent');
const csurf = require('csurf');
const cookieParser = require('cookie-parser');

const app = express();
app.use(express.json());

// MongoDB connection
mongoose.connect("mongodb://mongo:27017/snippetdb", { useNewUrlParser: true, useUnifiedTopology: true });
const db = mongoose.connection;

// Models
const User = mongoose.model('User', new mongoose.Schema({
    username: { type: String, unique: true },
    password: String
}));

const Snippet = mongoose.model('Snippet', new mongoose.Schema({
    code: String,
    language: String,
    description: String,
    access: { type: String, enum: ['public', 'private'], default: 'public' },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}));


// Session middleware
app.use(
    session({
      secret: process.env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
    })
  );

// Authentication Middleware
const authenticate = (req, res, next) => {
    if (!req.session.userId) {
        return res.status(401).json({ message: 'Unauthorized' });
    }
    next();
};

// CSRF protection
app.use(cookieParser());

const csrfProtection = csurf({ cookie: false });
app.use(csrfProtection);
// Endpoint to get CSRF token (for frontend to fetch and use)
app.get("/csrf-token", (req, res) => {
    res.json({ csrfToken: req.csrfToken() });
  });


// Routes
app.post('/register', async (req, res) => {
    try {
        const { username, password } = req.body;
        const existingUser = await User.findOne({ username });
        if (existingUser) {
            return res.status(400).json({ message: 'Username already exists' });
        }
        const hashedPassword = await bcrypt.hash(password, 10);
        const user = new User({ username, password: hashedPassword });
        await user.save();
        res.status(201).json({ message: 'User registered successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error registering user' });
    }
});

app.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        const user = await User.findOne({ username });
        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }
        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }
        req.session.userId = user._id;
        res.json({ message: 'Logged in successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error logging in' });
    }
});

app.post('/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({ message: 'Error logging out' });
        }
        res.json({ message: 'Logged out successfully' });
    });
});

// Create new code snippet
app.post('/snippets', authenticate, async (req, res) => {
    try {
        const { code, language, description, access = 'public' } = req.body;
        const snippet = new Snippet({
            code,
            language,
            description,
            access,
            owner: req.session.userId
        });
        await snippet.save();
        res.status(201).json(snippet);
    } catch (error) {
        res.status(500).json({ message: 'Error creating snippet' });
    }
});

// List code snippets
app.get('/snippets', authenticate, async (req, res) => {
    try {
        const snippets = await Snippet.find({
            $or: [
                { access: 'public' },
                { owner: req.session.userId, access: 'private' }
            ]
        });
        res.json(snippets);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching snippets' });
    }
});

// Update code snippet
app.put('/snippets/:id', authenticate, async (req, res) => {
    try {
        const snippet = await Snippet.findById(req.params.id);
        if (!snippet) {
            return res.status(404).json({ message: 'Snippet not found' });
        }
        if (snippet.owner.toString() !== req.session.userId.toString()) {
            return res.status(403).json({ message: 'Not authorized to update this snippet' });
        }
        const updatedSnippet = await Snippet.findByIdAndUpdate(req.params.id, req.body, { new: true });
        res.json(updatedSnippet);
    } catch (error) {
        res.status(500).json({ message: 'Error updating snippet' });
    }
});

// Delete code snippet
app.delete('/snippets/:id', authenticate, async (req, res) => {
    try {
        const snippet = await Snippet.findById(req.params.id);
        if (!snippet) {
            return res.status(404).json({ message: 'Snippet not found' });
        }
        if (snippet.owner.toString() !== req.session.userId.toString()) {
            return res.status(403).json({ message: 'Not authorized to delete this snippet' });
        }
        await Snippet.findByIdAndDelete(req.params.id);
        res.json({ message: 'Snippet deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error deleting snippet' });
    }
});

// AI Search Route
app.post('/ai-search', authenticate, async (req, res) => {
    try {
        const { query } = req.body;
        const ai_agent = new AIAgent(Snippet);
        const response = await ai_agent.ai_search(query);
        
        res.json({ results: response });
    } catch (error) {
        res.status(500).json({ message: 'Error performing AI search' });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
