/** True only in builds explicitly produced with `npm run build:demo`. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true"

export const DEMO_EMAIL = "stargazer@starlightmail.demo"
export const DEMO_TOKEN = "starlight-demo-session"
