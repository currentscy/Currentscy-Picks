// V3.7.4 regression: NFL and NCAA Top 5 cards must keep mobile team names readable.
// This checks the rendered markup contract and the winning CSS selectors.
// A live Safari visual smoke test is still required after GitHub Pages deployment.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const css=html.slice(html.indexOf('/* V3.7.4 mobile matchup-card hotfix:'),
                     html.indexOf('</style><style id="soccer-league-select-style">'));
test('the responsive two-column layout keeps rankings separate from team names',()=>{
 assert.ok(css.length>800,'mobile card styles exist');
 assert.match(css,/\.game-row \.rowtop\s*\{[^}]*display:grid/s);
 assert.match(css,/grid-template-columns:\s*minmax\(26px,36px\)\s+minmax\(0,1fr\)/);
 assert.match(css,/\.game-row \.rank\{[^}]*grid-column:1/s);
 assert.match(css,/\.game-row \.team\{[^}]*grid-column:2/s);
 assert.match(css,/\.game-row \.prob\{[^}]*grid-column:2;grid-row:2/s);
});
test('the layout stops teams and predicted winner from letter-by-letter wrapping',()=>{
 assert.match(css,/\.game-row \.team\{[^}]*overflow-wrap:normal;word-break:normal/s);
 assert.match(css,/\.game-row \.matchup-team \.name\{[^}]*word-break:normal;overflow-wrap:break-word/s);
 assert.match(css,/\.game-row \.prob\{[^}]*min-width:0;max-width:100%/s);
 assert.match(css,/@media\(max-width:390px\)\{[\s\S]*\.game-row \.rowtop\{grid-template-columns:28px minmax\(0,1fr\)/);
});
test('All Games and Top 5 Winners continue using the same safe game card',()=>{
 assert.match(html,/state\.sportTab==='Top 5 Winners'\?ranked:activeGames/);
 assert.match(html,/class="game-row"/);
 assert.match(html,/class="rowtop"/);
 assert.match(html,/class="team"/);
 assert.match(html,/class="prob"/);
 assert.match(html,/matchupTeams\(g\)/);
});
