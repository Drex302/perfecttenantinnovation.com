/*
 * Merchant / Swarm Boss application (b012 website path).
 *
 * The applicant creates their own Firebase login here (same project as the app, so they
 * sign in to the app with the same email/password), then we call the submitRoleApplication
 * callable with source 'web'. The server creates a pending 'applicant' account that staff
 * approve into merchant or swarm_boss. If the email already has a login, we sign in with the
 * password they typed and attach the application to that account (the server refuses if it's
 * already a tenant/landlord/provider/staff account).
 */
(function () {
  'use strict';

  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBaOnRBpdRvU-6qvZJHiqfwTnWnxVt8nh8',
    authDomain: 'perfect-tenant-app-bfaf7.firebaseapp.com',
    projectId: 'perfect-tenant-app-bfaf7',
    storageBucket: 'perfect-tenant-app-bfaf7.firebasestorage.app',
    messagingSenderId: '637835334506',
    appId: '1:637835334506:web:676b3a1802f32229c1cb13',
  };
  var RECAPTCHA_ENTERPRISE_KEY = '6LfMfv4sAAAAAI1lKWCQFfxYjdoCQIhOmGQFCLnF';
  var USE_EMULATOR = window.PTI_USE_EMULATOR === true;

  var form = document.getElementById('roleApplyForm');
  if (!form) return;
  var errEl = document.getElementById('a-error');
  var btn = form.querySelector('button[type="submit"]');

  var auth, functions;
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    if (!USE_EMULATOR) {
      try {
        firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider(RECAPTCHA_ENTERPRISE_KEY), true);
      } catch (e) { /* already active */ }
    }
    auth = firebase.auth();
    functions = firebase.app().functions('us-central1');
    if (USE_EMULATOR) {
      auth.useEmulator('http://localhost:9099', { disableWarnings: true });
      functions.useEmulator('localhost', 5001);
    }
  } catch (e) {
    console.error('[apply] Firebase init failed', e);
  }

  // ?role=swarm_boss preselects the Swarm Boss option.
  var params = new URLSearchParams(window.location.search);
  var preset = params.get('role');
  if (preset === 'swarm_boss' || preset === 'merchant') {
    var radio = form.querySelector('input[name="requestedRole"][value="' + preset + '"]');
    if (radio) radio.checked = true;
  }

  function selectedRole() {
    var r = form.querySelector('input[name="requestedRole"]:checked');
    return r ? r.value : 'merchant';
  }

  function relabel() {
    var merchant = selectedRole() === 'merchant';
    document.getElementById('a-business-label').textContent = merchant ? 'Shop or brand name' : 'Business or brand name';
    document.getElementById('a-desc-label').textContent = merchant ? 'What you sell' : 'What you promote';
  }
  Array.prototype.forEach.call(form.querySelectorAll('input[name="requestedRole"]'), function (r) {
    r.addEventListener('change', relabel);
  });
  relabel();

  function showError(msg) {
    errEl.textContent = msg;
    errEl.style.display = 'block';
  }

  function friendly(err) {
    var code = (err && err.code) || '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/invalid-login-credentials') {
      return 'That email already has a PTI login, and the password didn’t match. Use your existing password, or reset it from the app.';
    }
    if (code === 'auth/weak-password') return 'Please choose a stronger password (at least 8 characters).';
    if (code === 'auth/invalid-email') return 'Please enter a valid email address.';
    if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a few minutes and try again.';
    if (code === 'auth/multi-factor-auth-required') return 'This email belongs to a staff account. Please use a different email to apply.';
    if (code === 'functions/already-exists') return 'This email is already used by another kind of PTI account. Please apply with a different email.';
    if (code === 'functions/invalid-argument' && err.message) return err.message;
    if (code === 'functions/failed-precondition' && err.message) return err.message;
    return 'We couldn’t submit your application. Please try again, or email hello@perfecttenantinnovation.com.';
  }

  function signInOrCreate(email, password) {
    return auth.createUserWithEmailAndPassword(email, password).then(function (cred) {
      // Best effort: the app asks for a verified email before granting access.
      return cred.user.sendEmailVerification().catch(function () {}).then(function () { return cred.user; });
    }).catch(function (err) {
      if (err && err.code === 'auth/email-already-in-use') {
        return auth.signInWithEmailAndPassword(email, password).then(function (cred) { return cred.user; });
      }
      throw err;
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errEl.style.display = 'none';
    if (!auth || !functions) { showError('Applications are temporarily unavailable. Please try again later.'); return; }
    if (!form.reportValidity()) return;
    if (btn.disabled) return;

    var fd = new FormData(form);
    var email = String(fd.get('email') || '').trim();
    var password = String(fd.get('password') || '');
    var payload = {
      requestedRole: selectedRole(),
      firstName: String(fd.get('firstName') || '').trim(),
      lastName: String(fd.get('lastName') || '').trim(),
      phone: String(fd.get('phone') || '').trim(),
      businessName: String(fd.get('businessName') || '').trim(),
      description: String(fd.get('description') || '').trim(),
      website: String(fd.get('website') || '').trim(),
      source: 'web',
    };
    if (password.length < 8) { showError('Please choose a password with at least 8 characters.'); return; }

    btn.disabled = true;
    btn.textContent = 'Submitting…';

    signInOrCreate(email, password)
      .then(function () { return functions.httpsCallable('submitRoleApplication')(payload); })
      .then(function () {
        form.style.display = 'none';
        document.getElementById('applySuccessEmail').textContent = email;
        document.getElementById('applySuccess').style.display = 'block';
        window.ptiTrack && window.ptiTrack('role_application_submitted', { role: payload.requestedRole });
        // The applicant finishes in the app; don't leave a browser session behind.
        return auth.signOut().catch(function () {});
      })
      .catch(function (err) {
        console.error('[apply] failed', err && err.code);
        showError(friendly(err));
        btn.disabled = false;
        btn.textContent = 'Create account & apply';
      });
  });
})();
