/* 积分规则：只认事件类型和事件数据，不认识任何学习业务对象 */
(function () {
  function awardFor(type, data) {
    const d = data || {};
    switch (type) {
      case 'answer.submitted':
        return d.correct ? { points: 2, reason: '答对一题' } : null;
      case 'session.completed':
        return { points: 3, reason: '完成一轮练习' };
      case 'review.completed':
        return { points: 3, reason: '完成每日复习' };
      case 'exam.submitted': {
        if (typeof d.score !== 'number') return null;
        const out = [];
        if (d.pass && d.score >= (d.passLine || 60)) out.push({ points: 15, reason: '考试及格' });
        if (d.score === 100) out.push({ points: 10, reason: '考试满分' });
        return out.length ? out : null;
      }
      case 'user.login':
        return { points: 5, reason: '今日打卡' };
      case 'error.mastered':
        return { points: 3, reason: '错题已掌握' };
      case 'account.created':
        return null;
      default:
        return null;
    }
  }
  function normalizeAwards(type, data) {
    const raw = awardFor(type, data);
    if (!raw) return [];
    return Array.isArray(raw) ? raw : [raw];
  }
  window.PetRules = { awardFor: awardFor, normalizeAwards: normalizeAwards };
})();
