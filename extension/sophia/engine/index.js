/**
 * Sophia's text engine: counts, readability, density, tone and basic checks.
 *
 * A plain script, not a module, because Chrome loads content scripts that way. The manifest runs
 * it before content/content.js, and Node can import it for tests. Real grammar comes from
 * engine/engine.js (Harper), which runs in the service worker.
 */
(function () {
  'use strict';

  const STOP = new Set(['a','an','the','and','but','or','nor','for','yet','so',
    'in','on','at','to','by','of','up','as','is','it','be','was','are','were',
    'has','had','have','do','did','does','will','would','could','should','may',
    'might','shall','that','this','these','those','i','me','my','we','our',
    'you','your','he','him','his','she','her','they','them','their','with',
    'from','into','than','more','been','just','not','no','if','its',"it's",
    'can','all','which','what','who','when','where','how','there','here',
    'then','about','also','over','out','after','before','between','such']);

  const THESAURUS = {
    'good':['excellent','fine','solid','strong'], 'great':['remarkable','impressive','superb'],
    'bad':['poor','weak','flawed','inadequate'], 'big':['large','substantial','significant'],
    'small':['modest','minimal','limited'], 'very':['quite','highly','particularly'],
    'really':['truly','genuinely','indeed'], 'make':['create','build','craft','produce'],
    'get':['obtain','acquire','gain'], 'use':['employ','apply','leverage'],
    'show':['demonstrate','reveal','illustrate'], 'think':['believe','consider','regard'],
    'need':['require','demand','necessitate'], 'important':['crucial','vital','essential'],
    'change':['alter','modify','transform'], 'help':['assist','support','enable'],
    'look':['appear','examine','inspect'], 'work':['function','operate','execute'],
    'things':['elements','aspects','factors'], 'thing':['item','aspect','detail'],
    'way':['method','approach','technique'], 'people':['individuals','users','members'],
    'just':['simply','merely','precisely'], 'new':['novel','fresh','innovative'],
    'different':['distinct','varied','diverse'], 'know':['understand','recognize','grasp'],
    'want':['desire','seek','prefer'], 'problem':['issue','challenge','concern'],
    'like':['such as','similar to','comparable to'],
  };

  const TONE_POS  = new Set(['excellent','amazing','great','wonderful','fantastic','brilliant',
    'outstanding','perfect','love','best','happy','positive','success','beautiful',
    'helpful','exciting','joy','glad','pleased','effective','strong','achieve','improve']);
  const TONE_NEG  = new Set(['terrible','awful','horrible','bad','worst','hate','fail',
    'poor','wrong','difficult','problem','unfortunately','sorry','sad','angry',
    'frustrated','disappointed','weak','loss','struggle','risk','harm']);
  const TONE_FORM = new Set(['therefore','however','furthermore','moreover','consequently',
    'subsequently','regarding','accordingly','whereas','notwithstanding','demonstrate',
    'facilitate','utilize','commence','terminate','aforementioned','pursuant']);
  const TONE_CAS  = new Set(['hey','yeah','gonna','wanna','kinda','sorta','gotta',
    'nope','yep','okay','super','totally','literally','basically','stuff','awesome','cool']);
  const TONE_HEDGE= new Set(['maybe','perhaps','might','possibly','sometimes','often',
    'usually','generally','typically','apparently','seemingly','arguably','fairly',
    'somewhat','rather','quite','very','really','actually']);

  function syllables(word) {
    word = word.toLowerCase().replace(/[^a-z]/g, '');
    if (word.length <= 3) return 1;
    word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    return (word.match(/[aeiouy]{1,2}/g) || ['x']).length;
  }

  // Text in, results out. No DOM, no storage, no network.
  function localAnalyze(text) {
    const t = text.trim();
    const words = t.match(/\b[a-zA-Z''-]+\b/g) || [];
    const sents  = t.match(/[^.!?]+[.!?]+/g) || (t ? [t] : []);
    const wc = words.length, sc = sents.length;
    const chars = t.length;
    const readingTime = Math.max(1, Math.ceil(wc / 200));

    // Flesch reading ease
    const syl = words.reduce((s, w) => s + syllables(w), 0);
    const fe  = wc > 0 && sc > 0
      ? Math.max(0, Math.min(100, Math.round(206.835 - 1.015*(wc/sc) - 84.6*(syl/wc))))
      : 0;
    const readLabel = fe >= 80 ? 'Very Easy' : fe >= 70 ? 'Easy' : fe >= 60 ? 'Standard'
      : fe >= 50 ? 'Fairly Difficult' : fe >= 30 ? 'Difficult' : 'Dense';

    // Density
    const freq = Object.create(null); // no inherited keys: "constructor" is a word too
    for (const w of words) {
      const lw = w.toLowerCase();
      if (STOP.has(lw) || lw.length < 3) continue;
      freq[lw] = (freq[lw] || 0) + 1;
    }
    const density = Object.entries(freq).sort((a,b) => b[1]-a[1]).slice(0,10)
      .map(([word, count]) => ({
        word, count,
        pct: Math.round(count / wc * 100),
        level: count >= 4 ? 'dense' : count >= 3 ? 'heavy' : 'ok',
      }));

    // Tone
    const lw = words.map(w => w.toLowerCase());
    const pos = lw.filter(w => TONE_POS.has(w)).length;
    const neg = lw.filter(w => TONE_NEG.has(w)).length;
    const frm = lw.filter(w => TONE_FORM.has(w)).length;
    const cas = lw.filter(w => TONE_CAS.has(w)).length;
    const hdg = lw.filter(w => TONE_HEDGE.has(w)).length;
    const tone = {
      sentiment: pos > neg+1 ? 'Positive' : neg > pos+1 ? 'Negative' : 'Neutral',
      formality: frm > cas   ? 'Formal'   : cas > frm   ? 'Casual'   : 'Balanced',
      confidence: hdg/Math.max(1,wc) > 0.05 ? 'Hedged' : 'Assertive',
    };

    // Humanness (AI detection heuristic)
    const lens = sents.map(s => s.trim().split(/\s+/).length);
    const avg  = lens.reduce((a,b)=>a+b,0) / Math.max(1,lens.length);
    const cv   = Math.sqrt(lens.reduce((a,l)=>a+(l-avg)**2,0)/Math.max(1,lens.length))
                 / Math.max(1,avg);            // coefficient of variation → burstiness
    const unique = new Set(lw.filter(w=>!STOP.has(w))).size;
    const ttr    = wc > 5 ? unique / Math.max(1, lw.filter(w=>!STOP.has(w)).length) : 0.5;
    const lenScore = avg > 25 ? 0 : avg > 15 ? 0.5 : 1;
    const humanness = Math.min(100, Math.max(0,
      Math.round((Math.min(1,cv*2)*0.45 + ttr*0.35 + lenScore*0.20)*100)));

    // Word choice
    const wordChoice = density.filter(d => d.count>=2 && Object.hasOwn(THESAURUS, d.word))
      .slice(0,5).map(d => ({ word: d.word, synonyms: THESAURUS[d.word] }));

    // Corrections
    const corrections = [];
    for (let i=1; i<words.length; i++)
      if (words[i].toLowerCase()===words[i-1].toLowerCase())
        corrections.push({type:'spell', text:`"${words[i]}" appears twice in a row.`});
    if (/(?<!\w)i(?!\w)/.test(t))
      corrections.push({type:'grammar', text:'Lowercase "i" found — should be "I".'});
    for (const s of sents) {
      const f = s.trim()[0];
      if (f && /[a-z]/.test(f)) {
        corrections.push({type:'grammar', text:`Sentence doesn't start with a capital: "${s.trim().slice(0,30)}…"`});
        break;
      }
    }
    if (/  +/.test(t)) corrections.push({type:'grammar', text:'Double spaces detected.'});

    return { words:wc, chars, sentences:sc, readingTime, fleschEase:fe, readLabel,
             density, tone, humanness, wordChoice, corrections };
  }

  // Common misspellings for the as-you-type underline. No prototype, so a lookup of
  // "constructor" finds nothing.
  const SPELL_DICT = Object.assign(Object.create(null), {
    'teh':'the','hte':'the','adn':'and','nad':'and','waht':'what',
    'taht':'that','thta':'that','fo':'of','siad':'said','si':'is',
    'recieve':'receive','beleive':'believe','definately':'definitely',
    'seperate':'separate','occured':'occurred','accomodate':'accommodate',
    'acheive':'achieve','adress':'address','begining':'beginning',
    'buisness':'business','catagory':'category','commitee':'committee',
    'concious':'conscious','dissapear':'disappear','embarass':'embarrass',
    'enviroment':'environment','existance':'existence','familar':'familiar',
    'finaly':'finally','foriegn':'foreign','freind':'friend',
    'goverment':'government','gaurd':'guard','happend':'happened',
    'harrass':'harass','hieght':'height','immedietly':'immediately',
    'independant':'independent','intresting':'interesting','knowlege':'knowledge',
    'lisence':'license','maintainance':'maintenance','millenium':'millennium',
    'necesary':'necessary','neccessary':'necessary','noticable':'noticeable',
    'occassion':'occasion','occurance':'occurrence','ommit':'omit',
    'persistance':'persistence','posession':'possession','prefered':'preferred',
    'presance':'presence','privelege':'privilege','profesional':'professional',
    'pronounciation':'pronunciation','questionaire':'questionnaire',
    'recomend':'recommend','relevent':'relevant','religous':'religious',
    'remeber':'remember','resistence':'resistance','rythm':'rhythm',
    'sensable':'sensible','sieze':'seize','similer':'similar',
    'speach':'speech','strenght':'strength','suceed':'succeed',
    'successfull':'successful','supose':'suppose','suprise':'surprise',
    'temperture':'temperature','tendancy':'tendency','therefor':'therefore',
    'tomorow':'tomorrow','tounge':'tongue','truely':'truly',
    'untill':'until','usualy':'usually','visable':'visible',
    'wierd':'weird','wether':'whether','writting':'writing',
    'thier':'their','alot':'a lot','arguement':'argument',
    'collegue':'colleague','concensus':'consensus','deccieve':'deceive',
    'dilema':'dilemma','embarress':'embarrass','exhilerate':'exhilarate',
    'florescent':'fluorescent','forseeable':'foreseeable','futher':'further',
    'grevious':'grievous','interupt':'interrupt','lieing':'lying',
    'literaly':'literally','mischevious':'mischievous','momento':'memento',
    'neice':'niece','peice':'piece','pharoah':'pharaoh','politican':'politician',
    'pyscology':'psychology','publically':'publicly','reccomend':'recommend',
    'repitition':'repetition','restaraunt':'restaurant','revelant':'relevant',
    'seige':'siege','senario':'scenario','seperately':'separately',
    'sillouette':'silhouette','souviner':'souvenir','storys':'stories',
    'succes':'success','sucess':'success','supercede':'supersede',
    'threshhold':'threshold','tyrany':'tyranny','vaccum':'vacuum',
    'vegitable':'vegetable','wich':'which','calender':'calendar',
    'mispell':'misspell','liase':'liaise','jist':'gist',
    'managable':'manageable','accomodation':'accommodation',
    'apparantly':'apparently','brocolli':'broccoli','cemetary':'cemetery',
    'changable':'changeable','collossal':'colossal','comittee':'committee',
    'correspondance':'correspondence','dilemna':'dilemma','dissapoint':'disappoint',
    'existance':'existence','febuary':'february','fourty':'forty',
    'grammer':'grammar','greatful':'grateful','gurantee':'guarantee',
    'harrassed':'harassed','idependence':'independence','inoccent':'innocent',
    'irresistable':'irresistible','jewlery':'jewelry','judgement':'judgment',
    'liasion':'liaison','loosing':'losing',
    'memeber':'member','nieghbor':'neighbor','occurence':'occurrence',
    'paralell':'parallel','passtime':'pastime',
    'perserverance':'perseverance','personnell':'personnel','preceed':'precede',
    'privelege':'privilege','priviledge':'privilege','queing':'queuing',
    'reoccur':'recur','repetative':'repetitive','ryhme':'rhyme',
    'sacrafice':'sacrifice','seargent':'sergeant','shielf':'shield',
    'skillfull':'skillful','soloution':'solution',
    'sophmore':'sophomore','suspecious':'suspicious','tatoo':'tattoo',
    'transfered':'transferred','truely':'truly','twelth':'twelfth',
    'unforgiveable':'unforgivable',
    'untill':'until','upto':'up to','vacum':'vacuum','visious':'vicious',
    'weild':'wield','wierd':'weird','writting':'writing','yesterdy':'yesterday',
  });

  // Seam for a future language model. Today it adds nothing: every result is local.
  async function aiAnalyze(_text) {
    return null;
  }

  globalThis.SophiaEngine = { localAnalyze, aiAnalyze, SPELL_DICT };
})();
