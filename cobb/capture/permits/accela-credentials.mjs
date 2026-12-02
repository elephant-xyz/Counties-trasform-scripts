/**
 * The Cobb Accela Citizen Access login. It is read from two JSON files kept outside any
 * repository and named by environment variables. Never commit the files, never log their
 * values (the scripts log field names and states only).
 *
 *   COBB_ACCELA_LOGIN_FILE    {"email", "password", "full_name", "phone"}
 *   COBB_ACCELA_ACCOUNT_FILE  {"username", "password" (optional, else the login file's),
 *                              "security_question", "security_answer"}
 */
import { readFileSync } from "node:fs";

function readJsonFromEnv(name) {
  const file = process.env[name];
  if (!file) throw new Error(`${name} is not set (see cobb/README.md, Settings)`);
  return JSON.parse(readFileSync(file, "utf8"));
}

export function readAccelaCredentials() {
  return { sec: readJsonFromEnv("COBB_ACCELA_LOGIN_FILE"), acct: readJsonFromEnv("COBB_ACCELA_ACCOUNT_FILE") };
}
