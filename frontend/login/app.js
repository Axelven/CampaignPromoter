import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, setPersistence, browserLocalPersistence, browserSessionPersistence, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyAU2Bswsvl2lhv6FRe3_NmQ3aNoC5pOVPI",
  authDomain: "campaignpromoter-eb8e1.firebaseapp.com",
  projectId: "campaignpromoter-eb8e1",
  storageBucket: "campaignpromoter-eb8e1.firebasestorage.app",
  messagingSenderId: "872162051844",
  appId: "1:872162051844:web:391322e617cf0518f3f251",
  measurementId: "G-N3BTKH9JWW"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

const errorMsg = document.getElementById("error-msg");

function showError(message) {
    errorMsg.textContent = message;
    errorMsg.style.display = "block";
}

function handleLoginSuccess(user, rememberMe) {
    user.getIdToken().then(token => {
        // Send the token to the backend to set a secure session cookie
        fetch("/api/auth/sessionLogin", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                idToken: token,
                rememberMe: rememberMe
            })
        })
        .then(response => {
            if (response.ok) {
                window.location.href = "/dashboard";
            } else {
                showError("Session login failed. Please try again.");
            }
        })
        .catch(err => {
            console.error("Login error:", err);
            showError("Network error. Please try again.");
        });
    });
}

let isLoggingOut = false;
if (localStorage.getItem('action_logout') === 'true') {
    isLoggingOut = true;
    localStorage.removeItem('action_logout');
    signOut(auth).finally(() => {
        isLoggingOut = false;
    });
}

// Check if already logged in
onAuthStateChanged(auth, (user) => {
    if (user && !isLoggingOut) {
        handleLoginSuccess(user, false);
    }
});

// Google Sign In
document.getElementById("google-login-btn").addEventListener("click", async () => {
    errorMsg.style.display = "none";
    const rememberMe = document.getElementById("remember-me").checked;
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
    signInWithPopup(auth, googleProvider)
        .then((result) => {
            handleLoginSuccess(result.user, rememberMe);
        })
        .catch((error) => {
            showError(error.message);
        });
});

let currentMode = 'signin';

document.getElementById('toggle-mode-btn').addEventListener('click', (e) => {
    e.preventDefault();
    currentMode = currentMode === 'signin' ? 'signup' : 'signin';
    const mainBtn = document.getElementById('main-action-btn');
    const toggleText = document.getElementById('toggle-text');
    const toggleBtn = document.getElementById('toggle-mode-btn');
    const title = document.querySelector('h1');
    const subtitle = document.querySelector('h1 + p');
    
    if (currentMode === 'signup') {
        title.textContent = 'Create Account';
        subtitle.textContent = 'Sign up to orchestrate your campaigns';
        mainBtn.textContent = 'Create Account';
        toggleText.textContent = 'Already a member?';
        toggleBtn.textContent = 'Login';
    } else {
        title.textContent = 'Login';
        subtitle.textContent = 'Enter your credentials to get in';
        mainBtn.textContent = 'Login';
        toggleText.textContent = 'Not a member?';
        toggleBtn.textContent = 'Create an account';
    }
});

// Email/Password Sign In
document.getElementById("email-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    errorMsg.style.display = "none";
    
    const email = document.getElementById("email").value;
    const password = document.getElementById("password").value;
    const rememberMe = document.getElementById("remember-me").checked;
    
    try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        
        if (currentMode === 'signup') {
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            handleLoginSuccess(userCredential.user, rememberMe);
        } else {
            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            handleLoginSuccess(userCredential.user, rememberMe);
        }
    } catch (error) {
        if (error.code === 'auth/email-already-in-use') {
            showError("An account already exists with this email. Please sign in instead.");
        } else if (error.code === 'auth/weak-password') {
            showError("Password should be at least 6 characters.");
        } else if (error.code === 'auth/invalid-credential' || error.code === 'auth/user-not-found' || error.code === 'auth/wrong-password') {
            showError("Invalid email or password.");
        } else {
            showError(error.message);
        }
    }
});
