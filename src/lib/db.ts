import { Pool } from "pg";

const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME || "tuckit",
  user: process.env.DB_USER || "guddu1cse",
  password: process.env.DB_PASSWORD || "Mysql@1112",
  ssl: process.env.DB_HOST && process.env.DB_HOST.includes("azure.com")
    ? { rejectUnauthorized: false }
    : false,
  max: 5,
});

export default pool;
