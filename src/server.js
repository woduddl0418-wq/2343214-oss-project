'use strict';

const { createServer } = require('./server/app');

const port = Number(process.env.PORT || 3000);
createServer().listen(port, () => {
  console.log(`StudyFlow listening on http://localhost:${port}`);
});
