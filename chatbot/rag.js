/*
 * Retrieval engine for the chatbot (the "R" in RAG).
 * Ranks knowledge-base entries against a question using BM25 keyword scoring.
 * Runs in the browser (offline answers) and in Node (to give Gemini its context).
 */
(function (root) {
  'use strict';

  var STOP = ('a an and are am as at be been but by can could did do does for from get give had has have how i if in into is it its ' +
    'me my of on or our please show should so some tell that the their them then there these they this those to us was we ' +
    'were what when where which who why will with would you about any also more list explain define question questions ' +
    'answer answers example examples sample find site portal page page need want know prepare common ask asked').split(' ');
  var STOPSET = {};
  STOP.forEach(function (w) { STOPSET[w] = true; });

  /* Words users type -> words the site actually uses. */
  var SYNONYMS = {
    cv: ['resume'], quant: ['quantitative'], math: ['quantitative'], maths: ['quantitative'],
    reasoning: ['logical'], english: ['verbal'], grammar: ['verbal'], oops: ['oop'], hire: ['hire'],
    deck: ['presentation'], slide: ['presentation'], ppt: ['presentation'], test: ['quiz'],
    behaviour: ['behavioral'], behavioural: ['behavioral'], email: ['contact'], networking: ['network'],
    speed: ['speed'], si: ['interest'], ci: ['interest'], dbms: ['database', 'dbms']
  };

  function stem(w) {
    if (w === 'quizzes') return 'quiz';
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(sses|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function words(s) {
    return String(s || '').toLowerCase().replace(/[’']/g, '').match(/[a-z0-9+#]+/g) || [];
  }

  function tokenize(s) {
    return words(s).filter(function (w) { return !STOPSET[w] && (w.length > 1 || w === 'c'); }).map(stem);
  }

  function createIndex(docs) {
    var df = {};
    var total = 0;
    var items = docs.map(function (d) {
      /* Title counts three times, category twice: they describe the entry best. */
      var tokens = [].concat(
        tokenize(d.title), tokenize(d.title), tokenize(d.title),
        tokenize(d.category), tokenize(d.category),
        tokenize(d.text)
      );
      var tf = Object.create(null);
      tokens.forEach(function (t) { tf[t] = (tf[t] || 0) + 1; });
      Object.keys(tf).forEach(function (t) { df['$' + t] = (df['$' + t] || 0) + 1; });
      total += tokens.length;
      return { doc: d, tf: tf, len: tokens.length, plainTitle: words(d.title).join(' ') };
    });
    var N = items.length || 1;
    var avg = total / N || 1;

    function idf(t) {
      var n = df['$' + t] || 0;
      return Math.log(1 + (N - n + 0.5) / (n + 0.5));
    }

    /* "HR questions", "show behavioral interview questions": return that whole set. */
    function questionSet(query) {
      var w = words(query);
      if (!w.some(function (x) { return /^(questions?|qa)$/.test(x); })) return null;
      var topics = { hr: /HR/, behavioral: /Behavioral/, behavioural: /Behavioral/, situational: /Situational/, technical: /^Technical \//  };
      var rest = tokenize(query).filter(function (t) { return !/^(interview|general|round|all)$/.test(t); });
      if (rest.length !== 1 || !Object.prototype.hasOwnProperty.call(topics, rest[0])) return null;
      var set = docs.filter(function (d) { return d.type === 'qa' && topics[rest[0]].test(d.category); });
      return set.length ? set.map(function (d) { return { doc: d, score: 1, coverage: 1, exact: false, set: true }; }) : null;
    }

    function search(query, limit) {
      var whole = questionSet(query);
      if (whole) return whole;
      var terms = tokenize(query).filter(function (t, i, a) { return a.indexOf(t) === i; });
      if (!terms.length) return [];
      var plainQuery = ' ' + words(query).join(' ') + ' ';
      var weightTotal = terms.reduce(function (s, t) { return s + idf(t); }, 0);
      var K1 = 1.4, B = 0.6;

      var results = items.map(function (it) {
        var score = 0, covered = 0;
        terms.forEach(function (term) {
          var variants = [term].concat((SYNONYMS[term] || []).map(stem));
          var best = 0;
          variants.forEach(function (v) {
            var f = it.tf[v];
            if (!f) return;
            var s = idf(v) * (f * (K1 + 1)) / (f + K1 * (1 - B + B * it.len / avg));
            if (s > best) best = s;
          });
          if (best > 0) { score += best; covered += idf(term); }
        });
        var coverage = weightTotal ? covered / weightTotal : 0;
        /* Big boost when the user typed an entry's title, e.g. "tell me about yourself". */
        var exact = it.plainTitle.length > 8 && plainQuery.indexOf(' ' + it.plainTitle + ' ') !== -1;
        if (exact) { score += 20; coverage = 1; }
        return { doc: it.doc, score: score * (0.4 + coverage), coverage: coverage, exact: exact };
      }).filter(function (r) {
        /* Drop weak matches so unrelated questions return nothing. */
        return r.score > 0 && r.coverage >= 0.4;
      }).sort(function (a, b) { return b.score - a.score; });

      if (!results.length) return [];
      var cutoff = results[0].score * 0.35;
      return results.filter(function (r) { return r.score >= cutoff; }).slice(0, limit || 6);
    }

    return { search: search };
  }

  /* Short follow-ups ("explain that more") reuse the previous question for retrieval. */
  function buildQuery(message, history) {
    var vague = /\b(it|that|this|those|these|them|more|above|previous|again)\b/i.test(message);
    if (!vague || tokenize(message).length > 2) return message;
    for (var i = (history || []).length - 1; i >= 0; i--) {
      if (history[i].role === 'user') return history[i].text + ' ' + message;
    }
    return message;
  }

  /* Answer built only from the site's data, used when Gemini is not available. */
  function localAnswer(message, results) {
    if (/^\s*(hi|hii+|hello|hey|namaste|good (morning|afternoon|evening))\b[\s!.]*$/i.test(message)) {
      return { reply: 'Hello! Ask me about interview questions, aptitude topics, resumes or company-wise sets.', sources: [] };
    }
    if (!results.length) {
      return {
        reply: "I couldn't find that in this portal's content. Try asking about HR or behavioral questions, " +
          'a company (TCS, Infosys, Google...), an aptitude topic, resume help or quizzes.',
        sources: []
      };
    }
    var top = results[0];
    if (top.set) {
      return {
        reply: '**' + top.doc.category + '**\n' +
          results.map(function (r) { return '- ' + r.doc.title; }).join('\n') +
          '\n\nType any one of these to see its sample answer.',
        sources: sourcesFrom(results)
      };
    }
    var clear = top.exact || results.length === 1 || top.score > results[1].score * 1.5;
    var picked = clear ? [top] : results.slice(0, 3);
    var reply = picked.map(function (r) {
      var d = r.doc;
      var body = d.text.length > 900 ? d.text.slice(0, 900).replace(/\s+\S*$/, '') + ' ...' : d.text;
      return '**' + d.title + '**\n' + body;
    }).join('\n\n');
    if (picked.every(function (r) { return r.doc.type === 'questions'; })) {
      reply += '\n\nThe site lists these questions without written answers.';
    }
    return { reply: reply, sources: sourcesFrom(picked) };
  }

  function sourcesFrom(results) {
    var seen = {};
    var out = [];
    results.forEach(function (r) {
      if (out.length >= 3 || seen[r.doc.url]) return;
      seen[r.doc.url] = true;
      out.push({ title: r.doc.type === 'qa' || r.doc.type === 'info' ? r.doc.category : r.doc.title, url: r.doc.url });
    });
    return out;
  }

  var api = {
    tokenize: tokenize,
    createIndex: createIndex,
    buildQuery: buildQuery,
    localAnswer: localAnswer,
    sourcesFrom: sourcesFrom
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CareerRAG = api;
})(typeof self !== 'undefined' ? self : this);
