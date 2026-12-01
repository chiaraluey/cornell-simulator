// Short history cards that appear the first time you walk up to a Cornell landmark.
const H = {
  'McGraw Tower': ['1891 · Cornell Chimes', 'The Chimes first rang at the university\'s opening on October 7, 1868, a gift of Jennie McGraw. The 173-foot tower went up in 1891, and students still climb its 161 steps to play the bells three times a day.'],
  'Uris Library': ['1891 · William Henry Miller', 'Built as the original University Library. Its A.D. White Library reading room, with three tiers of cast-iron stacks, is one of the most photographed rooms on campus.'],
  'Sage Chapel': ['1875 · Gift of Henry W. Sage', 'The university\'s non-denominational chapel. Ezra Cornell, Andrew Dickson White and Jennie McGraw are buried in its memorial antechapel.'],
  'Willard Straight Hall': ['1925 · Student union', 'One of the first college student unions in the country, given by Dorothy Whitney Straight in memory of her husband Willard Straight, Class of 1901. In April 1969 students of the Afro-American Society occupied it, a turning point in Cornell\'s history.'],
  'Morrill Hall': ['1868 · Cornell\'s first building', 'The first building finished on campus, named for Senator Justin Smith Morrill, whose 1862 Land-Grant Act made Cornell New York\'s land-grant university.'],
  'White Hall': ['1868 · Stone Row', 'Part of Stone Row with Morrill and McGraw Halls: the three gray stone buildings that faced the Arts Quad when Cornell opened.'],
  'McGraw Hall': ['1872 · Stone Row', 'The third building of Stone Row, named for John McGraw. It once held the university library and museum.'],
  'Goldwin Smith Hall': ['1906 · Arts and Sciences', 'Home of the College of Arts and Sciences, named for Goldwin Smith, the English historian who taught at Cornell for free in its early years.'],
  'Sibley Hall': ['1871 · Architecture, Art and Planning', 'Named for Hiram Sibley, a founder of Western Union. The domed building closes the north end of the Arts Quad and houses the architecture school.'],
  'Lincoln Hall': ['1888 · Music', 'Built for civil engineering in 1888 and now home of the Department of Music.'],
  'Bailey Hall': ['1912 · Auditorium', 'Named for Liberty Hyde Bailey, dean of the College of Agriculture. With about 1,300 seats it hosts concerts, lectures and the largest classes on campus.'],
  'Olin Library': ['1961 · Research library', 'Cornell\'s main graduate library, named for John M. Olin, Class of 1913. It stands on the site of Boardman Hall, the old law school.'],
  'Barton Hall': ['1915 · Drill hall', 'Built as an armory and drill hall for military training. On May 8, 1977 the Grateful Dead played a concert here that many fans call their best ever.'],
  'Statler Hall': ['1950 · Hotel school', 'Home of the School of Hotel Administration, the first university hotel school in the US (founded 1922), with the Statler Hotel next door run partly by students.'],
  'Day Hall': ['1947 · Administration', 'The university\'s administration building, named for Edmund Ezra Day, Cornell\'s president from 1937 to 1949.'],
  'Baker Laboratory': ['1923 · Chemistry', 'Built with a gift from banker George F. Baker. Several Nobel Prize-winning chemists did their work here.'],
  'Risley Hall': ['1913 · Residence hall', 'Built as a Collegiate Gothic women\'s residence. It is now a residential community for the creative and performing arts.'],
  'Balch Hall': ['1929 · Residence hall', 'A Collegiate Gothic women\'s residence on North Campus, given by Allen and Janet Balch.'],
  'Libe Slope': ['Slope Day', 'The steep lawn below Uris Library. Each May, on the last day of classes, thousands of students gather here for Slope Day.'],
  'Beebe Lake': ['Triphammer Falls', 'A small lake formed by a dam on Fall Creek above Triphammer Falls. Students skated on it in winter, and a toboggan slide once ran down to the ice.'],
  'Suspension Bridge': ['1901 · Fall Creek Gorge', 'First built in 1901 and replaced in 1961, this footbridge hangs high over Fall Creek Gorge and links central campus to North Campus.'],
  'Ithaca Falls': ['150 feet', 'At about 150 feet tall and 175 feet wide, the largest waterfall within the city of Ithaca. Fall Creek drops here on its way to Cayuga Lake.'],
  'Schoellkopf Field': ['1915 · Big Red football', 'Cornell\'s football stadium, carved into the hillside above Cascadilla Gorge. Its Crescent grandstand has looked over the field since 1924.'],
  'Cascadilla Gorge': ['Gorge trail', 'A stone stairway trail climbs this gorge past waterfalls from downtown Ithaca up to Collegetown.'],
  'The Commons': ['1974 · Downtown Ithaca', 'Ithaca\'s pedestrian mall, opened in 1974 on State Street, full of shops and restaurants.'],
  'Ezra Cornell statue': ['1919 · Hermon MacNeil', 'Ezra Cornell, telegraph pioneer, founded the university in 1865 with the motto: "I would found an institution where any person can find instruction in any study."'],
  'Andrew Dickson White statue': ['1915 · Karl Bitter', 'A.D. White co-founded Cornell and was its first president, from 1866 to 1885. Legend says he and Ezra climb down at midnight to meet in the middle of the Quad.'],
};

export function makeHistory({ PLACES, P, statues }) {
  const el = document.getElementById('hist'), items = [];
  for (const p of PLACES) {
    const h = H[p.name];
    if (h && !items.some(i => i.name === p.name)) items.push({ name: p.name, x: p.x, z: p.z, h, r: p.b ? Math.max(26, Math.hypot(p.b.maxx - p.b.minx, p.b.maxz - p.b.minz) / 2 + 12) : 60 });
  }
  for (const s of statues) items.push({ name: s.name + ' statue', x: s.home[0], z: s.home[1], h: H[s.name + ' statue'], r: 12 });
  const seen = new Set();
  let showT = 0, next = 0;
  function show(it) {
    el.querySelector('.hist-k').textContent = it.h[0];
    el.querySelector('.hist-t').textContent = it.name;
    el.querySelector('.hist-p').textContent = it.h[1];
    el.classList.add('on'); showT = 12;
  }
  el.onclick = () => { showT = 0; el.classList.remove('on'); };
  function update(dt, active) {
    if (showT > 0 && (showT -= dt) <= 0) el.classList.remove('on');
    const now = performance.now();
    if (!active || now < next || showT > 3) return;
    next = now + 400;
    let best = null, bd = Infinity;
    for (const it of items) {
      if (seen.has(it.name)) continue;
      const d = Math.hypot(it.x - P.pos.x, it.z - P.pos.z);
      if (d < it.r && d < bd) { bd = d; best = it; }
    }
    if (best) { seen.add(best.name); show(best); }
  }
  return { update, count: items.length };
}
