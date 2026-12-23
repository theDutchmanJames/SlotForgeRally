process.env.TZ = 'Europe/Amsterdam'; // (the page shows the local time of the club: the tests are the same on every computer)
const { rulesHtml, qrHtml, CREDIT } = require('../renderer/report.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
{ const h = rulesHtml({ title: 'Club <Rules>', html: '<h2>Safety</h2><ul><li><b>No</b> pushing</li></ul><script>x()</script><font color="#ff0000" size="5">Red</font>' });
  ok('the rules page has the title and the formatting', h.includes('<title>Club &lt;Rules&gt;</title>') && h.includes('<h2>Safety</h2>') && h.includes('<li><b>No</b> pushing</li>') && h.includes('size="5"'));
  ok('the printed rules have no credit at all (it is only on the screen)', !h.includes('credit') && !h.includes('theDutchmanJames') && !h.includes('Claude') && !h.includes('special thanks') && CREDIT.every((l: string) => !h.includes(l.slice(0, 20))));
  ok('unsafe things in the rules never reach the printed page', !h.includes('<script'));
  ok('the credit text on the screen is exactly as asked', CREDIT.join('\n') === ["This App has been made by theDutchmanJames, Codex & Claude.","Special thanks to Bjorn and Joanne and the members of:","@SlotForum.com: Kevan, Roguejackal, Jivko, Dangermouse, beardy56, DeanJ, pfuetze,","Slotranger, Angelsoft, Gripping Pneus, Steve-E-D, martincheman and many more!"].join('\n')); }
{ const h = qrHtml({ title: 'Rally <tonight>', url: 'http://192.168.1.5:8080/', svg: '<svg id="qr"></svg>', lines: [] });
  ok('the QR page: its title is safe, with the code, the address, and words for a rally', h.includes('Rally &lt;tonight&gt;') && h.includes('<svg id="qr">') && h.includes('192.168.1.5:8080') && !/\brace\b/i.test(h.replace(/<[^>]*>/g, ' '))); }

console.log(fails ? fails + ' REPORT TESTS FAILED' : 'ALL REPORT TESTS PASSED'); process.exit(fails ? 1 : 0);
