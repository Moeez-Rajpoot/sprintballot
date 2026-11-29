// Small shared helpers for the security tests, so the tests themselves stay short.

// The demo Project Manager that exists in mock mode (the login page shows these details too).
export const PM_EMAIL = 'moeez@example.com';
export const DEMO_PASSWORD = 'Passw0rd!';

// Opens the login page, types the email and password, and presses "Sign in".
export async function typeLoginAndSubmit(page, email, password) {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(email);
  await page.getByTestId('login-password').fill(password);
  await page.getByTestId('login-submit').click();
}

// Logs in as the demo Project Manager and waits until the dashboard is shown.
export async function loginAsProjectManager(page) {
  await typeLoginAndSubmit(page, PM_EMAIL, DEMO_PASSWORD);
  await page.waitForURL('**/dashboard');
}

// Fills the signup form and presses "Create account".
export async function typeSignupAndSubmit(page, { name, email, password }) {
  await page.goto('/signup');
  await page.getByTestId('signup-name').fill(name);
  await page.getByTestId('signup-email').fill(email);
  await page.getByTestId('signup-password').fill(password);
  await page.getByTestId('signup-submit').click();
}
