# Troubleshooting

| You see | Try |
| --- | --- |
| `Failed to fetch` in Bmail | Check your connection. In Live Server, turn on Allow Localhost in Neon Auth |
| `Unexpected token '<'` | Your copy is old, or the page is served without the API. Run `git pull` and hard-refresh (`Ctrl+Shift+R`) |
| `Sign in first` | Your session ended. Log out and sign in again |
| Sign-in blocked on a new web address | Add the address to Neon Auth's trusted domains |
| A change doesn't show up | Hard-refresh with `Ctrl+Shift+R` |
