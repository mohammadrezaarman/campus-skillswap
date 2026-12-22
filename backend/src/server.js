const app = require('./app');
const { port } = require('./config');
app.listen(port, () => console.log('Campus SkillSwap API listening on port ' + port));
