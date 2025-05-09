const express = require('express');
const path = require('path');
const admin = require('firebase-admin');
const cookieParser = require('cookie-parser');
const dotenv = require('dotenv');
const session = require('express-session');
const fs = require('fs');

// Import authentication helpers
const {
    loginUser,
    registerUser,
    createSessionCookie,
    verifySessionCookie,
} = require('./auth');

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Load service account for Firebase Admin SDK
const serviceAccount = require('./serviceAccountKey.json');

// Configure Firebase Admin SDK
const firebaseConfig = {
    credential: admin.credential.cert(serviceAccount),
    databaseURL: process.env.FIREBASE_DATABASE_URL
};

console.log('Firebase Admin SDK configured with serviceAccountKey.json');

// Initialize Firebase Admin
try {
    admin.initializeApp(firebaseConfig);
    console.log('Firebase Admin SDK initialized successfully');
} catch (error) {
    console.error('Error initializing Firebase Admin SDK:', error);
    process.exit(1);
}

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(session({
    secret: process.env.SESSION_SECRET || 'mobishare-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: process.env.NODE_ENV === 'production',
        maxAge: 60 * 60 * 24 * 5 * 1000 // 5 days
    }
}));

// Flash message middleware
app.use((req, res, next) => {
    res.locals.success = req.session.success;
    res.locals.error = req.session.error;
    res.locals.errors = req.session.errors;
    res.locals.formData = req.session.formData;

    // Clear flash messages after they've been used
    delete req.session.success;
    delete req.session.error;
    delete req.session.errors;
    delete req.session.formData;

    next();
});

// Middleware to pass Firebase configuration to templates
app.use((req, res, next) => {
    // Create a client-side Firebase configuration object from environment variables
    res.locals.firebaseConfig = {
        apiKey: process.env.FIREBASE_API_KEY,
        authDomain: process.env.FIREBASE_AUTH_DOMAIN,
        projectId: process.env.FIREBASE_PROJECT_ID,
        storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
        messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
        appId: process.env.FIREBASE_APP_ID,
        measurementId: process.env.FIREBASE_MEASUREMENT_ID
    };

    if (!process.env.FIREBASE_API_KEY) {
        console.warn('FIREBASE_API_KEY not found in environment variables. Client-side Firebase will not work correctly.');
    }

    next();
});


// Middleware per verificare l'autenticazione
const checkAuth = async (req, res, next) => {
    const sessionCookie = req.cookies.session || '';

    if (sessionCookie) {
        try {
            const { success, user, error } = await verifySessionCookie(sessionCookie);

            if (success) {
				const userDoc = await admin.firestore().collection('users').doc(user.uid).get();
				
				if (userDoc.exists) {
					req.user = {
						uid: user.uid,
						email: user.email,
						ruolo: userDoc.data().ruolo,
						...userDoc.data()
					};
				} else {
					req.user = user;
				}
            } else {
                console.error('Session verification error:', error);
                req.user = null;
            }
        } catch (error) {
            console.error('Session verification exception:', error);
            req.user = null;
        }
    } else {
        req.user = null;
    }

    next();
};

app.use(checkAuth);

app.post('/sessionLogin', async (req, res) => {
    const idToken = req.body.idToken;

    if (!idToken) {
        console.error('No ID token provided');
        return res.status(400).json({ status: 'error', message: 'No ID token provided' });
    }

    // Creo un cookie di sessione che dura 5 giorni
    const expiresIn = 60 * 60 * 24 * 5 * 1000;

    try {
        console.log('Creating session cookie from ID token...');
        const { success, sessionCookie, cookieOptions, error } = await createSessionCookie(idToken, expiresIn);

        if (!success) {
            console.error('Failed to create session cookie:', error);
            return res.status(401).json({ status: 'error', message: error.message });
        }

        res.cookie('session', sessionCookie, cookieOptions);
        console.log('Session cookie created successfully');

        res.status(200).json({ status: 'success' });
    } catch (error) {
        console.error('Session creation error:', error);
        res.status(401).json({ status: 'error', message: 'Unauthorized' });
    }
});

app.get('/logout', (req, res) => {
    res.clearCookie('session', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        sameSite: 'lax'
    });
    res.redirect('/');
});

app.get('/', (req, res) => {
	if(req.user == null) {
		res.redirect('login')
	}else{
		res.render('index', {
			title: 'MobiShare - Home',
			currentPage: 'home',
			user: req.user,
		});
	}
});

app.get('/stato-parcheggio', (req, res) => {
    res.render('stato-parcheggio', {
        title: 'Stato del Parcheggio',
        currentPage: null,
        user: req.user,
        parcheggi: [
            {
                id: 1,
                biciDisponibili: 4,
                monopattiniDisponibili: 2,
                veicoli: [
                    { tipo: 'Bicicletta', id: 'B101', stato: 'Disponibile' },
                    { tipo: 'Monopattino', id: 'M202', stato: 'In carica' }
                ]
            },
            {
                id: 2,
                biciDisponibili: 3,
                monopattiniDisponibili: 1,
                veicoli: [
                    { tipo: 'Monopattino', id: 'M204', stato: 'In manutenzione' }
                ]
            },
            {
                id: 3,
                biciDisponibili: 0,
                monopattiniDisponibili: 0,
                veicoli: []
            }
        ]
    });
});

app.get('/contatti', (req, res) => {
    res.render('contatti', {
        title: 'MobiShare - Contatti',
        currentPage: 'home',
        user: req.user
    });
});
app.get('/login', (req, res) => {
    if (req.user) {
        return res.redirect('/');
    }
    res.render('login', {
        title: 'MobiShare - Accedi',
        currentPage: 'login',
        user: req.user
    });
});

app.post('/login', async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        req.session.error = 'Inserisci email e password';
        return res.redirect('/login');
    }

    try {
        const { success, user, error } = await loginUser(email, password);

        if (!success) {
            console.error('Login failed:', error);
            req.session.error = error.message;
            return res.redirect('/login');
        }

        // Create session with ID token
        const expiresIn = 60 * 60 * 24 * 5 * 1000; // 5 days
        const { success: cookieSuccess, sessionCookie, cookieOptions, error: cookieError } = await createSessionCookie(user.idToken, expiresIn);

        if (!cookieSuccess) {
            console.error('Session cookie creation failed:', cookieError);
            req.session.error = 'Errore durante l\'autenticazione. Riprova più tardi.';
            return res.redirect('/login');
        }

        res.cookie('session', sessionCookie, cookieOptions);
        return res.redirect('/');

    } catch (error) {
        console.error('Login error:', error);
        req.session.error = 'Errore durante il login. Riprova più tardi.';
        return res.redirect('/login');
    }
});

app.get('/register', (req, res) => {
    if (req.user) {
        return res.redirect('/');
    }
    res.render('register', {
        title: 'MobiShare - Registrati',
        currentPage: 'register',
        user: req.user
    });
});

app.post('/register', async (req, res) => {
    const { name, email, password, confirmPassword } = req.body;
    const errors = {};

    // Form validation
    if (!name) errors.name = 'Il nome è obbligatorio';
    if (!email) errors.email = 'L\'email è obbligatoria';
    if (!password) errors.password = 'La password è obbligatoria';
    if (password && password.length < 8) errors.password = 'La password deve contenere almeno 8 caratteri';
    if (!confirmPassword) errors.confirmPassword = 'Conferma la tua password';
    if (password !== confirmPassword) errors.confirmPassword = 'Le password non corrispondono';

    // If there are validation errors
    if (Object.keys(errors).length > 0) {
        req.session.errors = errors;
        req.session.formData = { name, email };
        return res.redirect('/register');
    }

    try {
        // Use auth helper to register user
        const { success, user, error } = await registerUser(email, password, name);

        if (!success) {
            console.error('Registration failed:', error);

            // Handle specific errors from auth.js
            if (error.field) {
                errors[error.field] = error.message;
                req.session.errors = errors;
            } else {
                req.session.generalError = error.message;
            }

            req.session.formData = { name, email };
            return res.redirect('/register');
        }
		
		await admin.firestore().collection('users').doc(user.uid).set({
			nome: name,
			email: email,
			ruolo: 'utente',
			createdAt: admin.firestore.FieldValue.serverTimestamp()
		});
		
        console.log('User registered successfully, now logging in');

        // Use auth helper to login and get ID token
        const loginResult = await loginUser(email, password);

        if (!loginResult.success) {
            console.error('Auto-login after registration failed:', loginResult.error);
            req.session.success = 'Account creato con successo! Accedi per continuare.';
            return res.redirect('/login');
        }

        // Create session with ID token
        const expiresIn = 60 * 60 * 24 * 5 * 1000; // 5 days
        const { success: cookieSuccess, sessionCookie, cookieOptions, error: cookieError } =
            await createSessionCookie(loginResult.user.idToken, expiresIn);

        if (!cookieSuccess) {
            console.error('Session cookie creation failed:', cookieError);
            req.session.success = 'Account creato con successo! Accedi per continuare.';
            return res.redirect('/login');
        }

        // Set the cookie
        res.cookie('session', sessionCookie, cookieOptions);

        // Redirect to home page with success message
        req.session.success = 'Account creato con successo! Benvenuto su MobiShare!';
        return res.redirect('/');
    } catch (error) {
        console.error('Registration error:', error);
        req.session.generalError = 'Errore durante la registrazione. Riprova più tardi.';
        req.session.formData = { name, email };
        return res.redirect('/register');
    }
});

// Password reset route - only handles the page rendering, actual reset is client-side
app.get('/reset-password', (req, res) => {
    res.render('reset-password', {
        title: 'MobiShare - Reimposta Password',
        currentPage: '',
        user: req.user
    });
});

app.get('/vehicles', async (req, res) => {
    if (!req.user) {
        return res.redirect('/login');
    }

    try {
        const vehiclesSnapshot = await admin.firestore().collection('vehicles').get();
        const vehicles = [];
        vehiclesSnapshot.forEach(doc => {
            vehicles.push({
                id: doc.id,
                ...doc.data()
            });
        });

        res.render('vehicles', {
            title: 'MobiShare - Veicoli Disponibili',
            currentPage: 'vehicles',
            user: req.user,
            vehicles
        });
    } catch (error) {
        console.error('Error fetching vehicles:', error);
        req.session.error = 'Errore nel recupero dei veicoli. Riprova più tardi.';
        res.render('vehicles', {
            title: 'MobiShare - Veicoli Disponibili',
            currentPage: 'vehicles',
            user: req.user,
            vehicles: []
        });
    }
});

app.post('/rent-vehicle', async (req, res) => {
    if (!req.user) {
        return res.redirect('/login');
    }

    const { vehicleId } = req.body;

    if (!vehicleId) {
        req.session.error = 'Veicolo non specificato';
        return res.redirect('/vehicles');
    }

    try {
        // Get vehicle data
        const vehicleRef = admin.firestore().collection('vehicles').doc(vehicleId);
        const vehicleDoc = await vehicleRef.get();

        if (!vehicleDoc.exists) {
            req.session.error = 'Veicolo non trovato';
            return res.redirect('/vehicles');
        }

        const vehicle = vehicleDoc.data();

        if (!vehicle.available) {
            req.session.error = 'Veicolo non disponibile';
            return res.redirect('/vehicles');
        }

        // Create a new ride in Firestore
        const newRide = {
            userId: req.user.uid,
            vehicleId,
            vehicleName: vehicle.name,
            vehicleType: vehicle.type,
            startTime: admin.firestore.FieldValue.serverTimestamp(),
            endTime: null,
            cost: 0,
            pricePerMinute: vehicle.pricePerMinute,
            status: 'active',
            startLocation: vehicle.location
        };

        const rideRef = await admin.firestore().collection('rides').add(newRide);

        // Update vehicle availability
        await vehicleRef.update({
            available: false,
            currentRide: rideRef.id
        });

        // Redirect to my-rides page with success message
        req.session.success = 'Noleggio avviato con successo!';
        return res.redirect('/my-rides');
    } catch (error) {
        console.error('Error starting ride:', error);
        req.session.error = 'Si è verificato un errore durante il noleggio. Riprova più tardi.';
        return res.redirect('/vehicles');
    }
});

app.get('/my-rides', async (req, res) => {
    if (!req.user) {
        return res.redirect('/login');
    }

    try {
        // Get user's rides from Firestore
        const ridesSnapshot = await admin
            .firestore()
            .collection('rides')
            .where('userId', '==', req.user.uid)
            .orderBy('startTime', 'desc')
            .get();

        const rides = [];
        ridesSnapshot.forEach(doc => {
            rides.push({
                id: doc.id,
                ...doc.data(),
                startTime: doc.data().startTime ? doc.data().startTime.toDate() : null,
                endTime: doc.data().endTime ? doc.data().endTime.toDate() : null
            });
        });

        res.render('my-rides', {
            title: 'MobiShare - Le Mie Corse',
            currentPage: 'my-rides',
            user: req.user,
            rides
        });
    } catch (error) {
        console.error('Error fetching rides:', error);
        req.session.error = 'Errore nel recupero delle corse. Riprova più tardi.';
        res.render('my-rides', {
            title: 'MobiShare - Le Mie Corse',
            currentPage: 'my-rides',
            user: req.user,
            rides: []
        });
    }
});

app.get('/api/vehicles', async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ error: 'Non autenticato' });
    }

    try {
        const vehiclesSnapshot = await admin.firestore().collection('vehicles').get();
        const vehicles = [];
        vehiclesSnapshot.forEach(doc => {
            vehicles.push({
                id: doc.id,
                ...doc.data()
            });
        });
        res.json(vehicles);
    } catch (error) {
        res.status(500).json({ error: 'Errore nel recupero dei veicoli' });
    }
});

app.get('/products', (req, res) => {
    res.render('products', {
        title: 'MobiShare - Prodotto',
        currentPage: 'products',
        user: req.user
    });
});

app.get('/rate', (req, res) => {
    res.render('rate', {
        title: 'MobiShare - Rate',
        currentPage: 'rate',
        user: req.user
    });
});

app.get('/recharge-credit', (req, res) => {
    res.render('recharge-credit', {
      title: 'Gestione Credito',
      currentPage: null, 
      user: { credito: 42.50 },
      ricariche: [
        { data: '2025-04-01', importo: 10 },
        { data: '2025-03-20', importo: 20 },
        { data: '2025-02-15', importo: 15 }
      ]
    });
  });

  app.get('/profile', (req, res) => {
    if (!req.user) {
        return res.redirect('/login');
    }

    res.render('profile', {
        title: 'Profilo Utente',
        currentPage: 'profile',
        user: req.user
    });
});

app.get('/gestione-utenti-sospesi', (req, res) => {
    res.render('gestione-utenti-sospesi', {
        title: 'Gestione Utenti Sospesi',
        user: req.user,
        currentPage: 'utenti-sospesi' // o null se vuoi evitare l’"active"
    });
});


app.get('/compiti-tecnici', (req, res) => {
    res.render('compiti-tecnici', {
        title: 'Compiti Tecnici',
        currentPage: null,
        user: req.user
    });
});

app.get('/avvia-corsa', async (req, res) => {
    const parcheggi = [
        { id: 'p1', nome: 'Parcheggio A' },
        { id: 'p2', nome: 'Parcheggio B' }
    ];
    const mezzi = [
        { id: 'B001', tipo: 'Bicicletta', stato: 'Disponibile' ,id_parcheggio: 'p1'},
        { id: 'M002', tipo: 'Monopattino', stato: 'In carica',id_parcheggio: 'p2'},
    ];

    res.render('avvia-corsa', {
        title: 'Avvia Corsa',
        currentPage: null,
        user: req.user,
        parcheggi,
        mezzi
    });
});

app.listen(port, () => {
    console.log(`MobiShare running at http://localhost:${port}`);
});
