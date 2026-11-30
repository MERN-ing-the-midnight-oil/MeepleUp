/**
 * If the visitor already has a Firebase Auth session on meepleup.com,
 * send them into the web app at /app. Same-origin only (localStorage).
 */
(function () {
  'use strict';

  var APP_PATH = '/app/';

  var firebaseConfig = {
    apiKey: 'AIzaSyAjVgWb8wApwT1n0hSe_63nI5S3NgROAbI',
    authDomain: 'meepleup-951a1.firebaseapp.com',
    projectId: 'meepleup-951a1',
    storageBucket: 'meepleup-951a1.firebasestorage.app',
    messagingSenderId: '177622732549',
    appId: '1:177622732549:web:734792a7d3d5b0a942716c'
  };

  function redirectIfSignedIn() {
    if (typeof firebase === 'undefined') return;

    try {
      if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
      }
      firebase.auth().onAuthStateChanged(function (user) {
        if (user) {
          window.location.replace(APP_PATH);
        }
      });
    } catch (err) {
      // Keep marketing page if auth check fails
      console.warn('Auth redirect skipped:', err && err.message);
    }
  }

  redirectIfSignedIn();
})();
