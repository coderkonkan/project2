const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcrypt');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const bodyParser = require('body-parser');
const low = require('lowdb');
const FileSync = require('lowdb/adapters/FileSync');
const app = express();
const adapter = new FileSync('db.json');
const db = low(adapter);

// Initial database state
db.defaults({ 
    users: [],
    requests: [], 
    simulations: [], 
    stats: { 
        totalWaste: 1284, 
        totalEnergy: 450, 
        totalCO2: 85 
    } 
}).write();

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname))); // Serve frontend files

// Rate Limiting
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: { error: "Too many requests, please try again later." }
});

const authLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 20, // limit each IP to 20 login/signup requests per hour
    message: { error: "Too many authentication attempts, please try again later." }
});

app.use('/api/', apiLimiter);
app.use('/api/auth/', authLimiter);

// API: Auth
app.post('/api/auth/signup', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Username and password required" });
    const existing = db.get('users').find({ username }).value();
    if (existing) return res.status(400).json({ error: "Username already exists" });
    
    try {
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = { id: Date.now(), username, password: hashedPassword, tokens: 0 };
        db.get('users').push(newUser).write();
        res.status(201).json({ success: true, user: { username, tokens: 0 } });
    } catch (error) {
        res.status(500).json({ error: "Internal server error during signup" });
    }
});

app.post('/api/auth/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ error: "Username and password required" });
    
    const user = db.get('users').find({ username }).value();
    if (!user) return res.status(401).json({ error: "Invalid credentials" });
    
    try {
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.status(401).json({ error: "Invalid credentials" });
        res.json({ success: true, user: { username: user.username, tokens: user.tokens } });
    } catch (error) {
        res.status(500).json({ error: "Internal server error during login" });
    }
});

// API: Analysis
app.post('/api/analyze', (req, res) => {
    const { text } = req.body;
    const desc = text.toLowerCase();
    
    let type = 'Mixed Waste';
    let energyPotential = 'Low (1.2 kWh/kg)';
    let path = 'Landfill Disposal';
    let color = '#64748b';

    if (desc.match(/food|apple|banana|peel|vegetable|bread|organic|leaves|grass|wood/)) {
        type = 'Organic Waste';
        energyPotential = 'High (3.5 kWh/kg)';
        path = 'Biogas Digestion';
        color = '#10b981';
    } else if (desc.match(/bottle|plastic|cup|bag|pet|polythene|pvc/)) {
        type = 'Plastic Waste';
        energyPotential = 'Medium (2.8 kWh/kg)';
        path = 'Pyrolysis / Recycling';
        color = '#3b82f6';
    } else if (desc.match(/can|tin|iron|steel|metal|copper|aluminum|wire/)) {
        type = 'Metal Scrap';
        energyPotential = 'Low (0.5 kWh/kg)';
        path = 'Magnetic Separation / Smelting';
        color = '#f59e0b';
    } else if (desc.match(/phone|laptop|battery|circuit|charger|electronic|screen|tv|monitor/)) {
        type = 'E-Waste';
        energyPotential = 'Medium (2.1 kWh/kg)';
        path = 'Precious Metal Recovery';
        color = '#6366f1';
    }

    // Simulate AI delay
    setTimeout(() => {
        res.json({ type, energyPotential, path, color });
    }, 1500);
});

// API: Requests
app.get('/api/requests', (req, res) => {
    const requests = db.get('requests').value();
    res.json(requests);
});

app.post('/api/requests', (req, res) => {
    const type = req.body.type || 'Mix';
    const username = req.body.username;
    const newRequest = {
        id: Date.now(),
        type: type,
        status: 'requested',
        timestamp: new Date().toISOString(),
        location: 'Sector ' + (Math.floor(Math.random() * 10) + 1)
    };
    db.get('requests').push(newRequest).write();

    // Calculate tokens based on type
    let tokensEarned = 5; // default for Mix
    if (type === 'Organic') tokensEarned = 10;
    else if (type === 'Plastic') tokensEarned = 20;
    else if (type === 'Metal') tokensEarned = 30;
    else if (type === 'E-waste') tokensEarned = 50;

    if (username) {
        const userNode = db.get('users').find({ username });
        const user = userNode.value();
        if (user) {
            userNode.assign({ tokens: (user.tokens || 0) + tokensEarned }).write();
        }
    }

    res.status(201).json({ request: newRequest, tokensEarned });
});

app.patch('/api/requests/:id', (req, res) => {
    const { id } = req.params;
    const { status } = req.body;
    db.get('requests')
      .find({ id: parseInt(id) })
      .assign({ status })
      .write();
    res.json({ success: true });
});

// API: Simulations
app.post('/api/simulation', (req, res) => {
    const { power, energy, wasteType } = req.body;
    const newSim = {
        id: Date.now(),
        power,
        energy,
        wasteType,
        timestamp: new Date().toISOString()
    };
    db.get('simulations').push(newSim).write();
    
    // Update global stats
    const stats = db.get('stats').value();
    db.get('stats').assign({
        totalWaste: stats.totalWaste + 0.1, // simulated increment
        totalEnergy: stats.totalEnergy + parseFloat(energy),
        totalCO2: stats.totalCO2 + (parseFloat(energy) * 0.2) // simulated CO2 saving
    }).write();
    
    res.status(201).json(newSim);
});

// API: Gemini Chat
app.post('/api/chat', async (req, res) => {
    try {
        const { message } = req.body;
        
        if (!process.env.GEMINI_API_KEY) {
            return res.json({ reply: "System Alert: Gemini API key is not configured in the backend `.env` file." });
        }

        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ 
            model: "gemini-1.5-flash",
            systemInstruction: "You are a helpful Eco-Assistant for the Waste2Value Intelligence System. Your goal is to educate users on waste management, sustainability, and provide insights based on the platform's goals of reducing landfill waste and generating energy. Keep answers concise, friendly, and relevant."
        });

        const result = await model.generateContent(message);
        const response = await result.response;
        const text = response.text();

        res.json({ reply: text });
    } catch (error) {
        console.error("Gemini API Error:", error);
        res.status(500).json({ reply: "Sorry, I am currently experiencing connection issues. Please try again later." });
    }
});

// API: Reset User Tokens
app.post('/api/user/reset', (req, res) => {
    const { username } = req.body;
    if (!username) return res.status(400).json({ error: "Username required" });
    const userNode = db.get('users').find({ username });
    if (userNode.value()) {
        userNode.assign({ tokens: 0 }).write();
        res.json({ success: true, user: { username, tokens: 0 } });
    } else {
        res.status(404).json({ error: "User not found" });
    }
});

app.get('/api/stats', (req, res) => {
    const { username } = req.query;
    const stats = db.get('stats').value();
    const simulations = db.get('simulations').takeRight(10).value();
    let user = null;
    if (username) {
        const found = db.get('users').find({ username }).value();
        if (found) user = { username: found.username, tokens: found.tokens };
    }
    res.json({ stats, simulations, user });
});

// Start Server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Waste2Value Server running at http://localhost:${PORT}`);
});
