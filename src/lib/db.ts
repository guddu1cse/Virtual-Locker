import { Pool } from "pg";

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME || "tuckit",
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: (process.env.DB_SSL === "true" || (process.env.DB_HOST && (process.env.DB_HOST.includes("azure.com") || process.env.DB_HOST.includes("rds.amazonaws.com"))))
    ? { rejectUnauthorized: false }
    : false,
  max: 5,
});

export default pool;
