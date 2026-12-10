// Runs before every test file and before AppModule is imported.
// Variables already set win over .env, so tests always use the separate test database.
process.env.MYSQL_DATABASE = 'servicedesk_test';
process.env.BCRYPT_ROUNDS = '4';
process.env.NODE_ENV = 'test';
process.env.THROTTLE_LIMIT = '1000';
