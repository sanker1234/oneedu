export const idOf = value => value && typeof value === 'object' ? value._id : value || '';

export const toCsv = values => (Array.isArray(values) ? values.map(value => typeof value === 'string' ? value : value.name).filter(Boolean).join(', ') : '');

export const splitCsv = value => value.split(',').map(item => item.trim()).filter(Boolean);

export const skillSpecsToText = values => (Array.isArray(values) ? values.map(item => `${item.name}|${item.weight ?? 1}|${item.importance || 'high'}`).join(', ') : '');

export const parseSkillSpecs = (value, defaultWeight = 1, defaultImportance = 'high') => splitCsv(value).map(spec => {
  const [name, rawWeight, rawImportance] = spec.split('|').map(part => part.trim());
  const parsedWeight = rawWeight ? Number(rawWeight) : defaultWeight;
  const importance = ['low', 'medium', 'high', 'critical'].includes(rawImportance) ? rawImportance : defaultImportance;
  return { name, weight: Number.isFinite(parsedWeight) && parsedWeight >= 0 && parsedWeight <= 1 ? parsedWeight : defaultWeight, importance };
});

export const dateInput = value => value ? new Date(value).toISOString().slice(0, 10) : '';

export const newLinkDraft = kind => {
  if (kind === 'video') return { title: '', url: '', provider: 'YouTube', skill: '', needsReview: true, isVerified: false, lastVerifiedAt: '' };
  if (kind === 'certificate') return { label: '', url: '', type: 'Free', amount: '', currency: '', needsReview: true, isVerified: false, lastVerifiedAt: '' };
  return { label: '', url: '', provider: '', skill: '', type: 'Free', amount: '', currency: '', needsReview: true, isVerified: false, lastVerifiedAt: '' };
};

export const emptyForm = section => {
  const base = { isActive: true };
  if (section === 'streams') return { ...base, name: '', description: '' };
  if (section === 'substreams') return { ...base, name: '', description: '', stream: '', skills: [], skillsText: '' };
  if (section === 'roles') return { ...base, title: '', description: '', subDomain: '', requiredSkills: [], preferredSkills: [], careerInfo: { summary: '' } };
  if (section === 'courses') return {
    ...base, title: '', description: '', skill: '', skillsCovered: [], provider: '', type: 'Free', amount: '',
    currency: '', duration: '', level: 'Beginner', link: '', stream: '', subDomain: '', role: '',
    resourceLinks: [], certificateLinks: [], videoLinks: [], externalMetadata: { providerId: '', providerUrl: '', source: '' }, lastVerifiedAt: ''
  };
  if (section === 'certifications') return {
    ...base, name: '', issuer: '', examName: '', examCode: '', examUrl: '', officialUrl: '', amount: '', currency: '',
    difficulty: '', subDomain: '', roles: [], verificationStatus: 'unverified', lastVerifiedAt: ''
  };
  if (section === 'jobs') return {
    ...base, company: '', title: '', role: '', requirements: [], preferredSkills: [], salaryRange: '', currency: '',
    location: '', link: '', description: '', expiresAt: '', source: '', externalId: '', lastVerifiedAt: ''
  };
  return base;
};

export const toForm = (section, record) => {
  const form = { ...emptyForm(section), ...record, isActive: record.isActive !== false };
  if (section === 'substreams') {
    form.stream = idOf(record.stream);
    form.skillsText = toCsv(record.skills);
  }
  if (section === 'roles') {
    form.subDomain = idOf(record.subDomain);
    form.requiredSkillsText = skillSpecsToText(record.requiredSkills?.length ? record.requiredSkills : (record.skills || []).map(name => ({ name })));
    form.preferredSkillsText = skillSpecsToText(record.preferredSkills);
    form.careerInfoSummary = record.careerInfo?.summary || '';
    form.careerInfoResponsibilities = toCsv(record.careerInfo?.responsibilities);
    form.careerInfoWorkEnvironment = record.careerInfo?.workEnvironment || '';
    form.careerInfoOutlook = record.careerInfo?.outlook || '';
  }
  if (section === 'courses') {
    form.stream = idOf(record.stream);
    form.subDomain = idOf(record.subDomain);
    form.role = idOf(record.role);
    form.skillsCoveredText = toCsv(record.skillsCovered?.length ? record.skillsCovered : [record.skill]);
    form.amount = record.amount ?? '';
    form.lastVerifiedAt = dateInput(record.lastVerifiedAt);
    form.externalMetadata = {
      providerId: record.externalMetadata?.providerId || '',
      providerUrl: record.externalMetadata?.providerUrl || '',
      source: record.externalMetadata?.source || '',
      additional: record.externalMetadata?.additional
    };
  }
  if (section === 'certifications') {
    form.subDomain = idOf(record.subDomain);
    form.roles = (record.roles || []).map(idOf);
    form.amount = record.amount ?? '';
    form.lastVerifiedAt = dateInput(record.lastVerifiedAt);
  }
  if (section === 'jobs') {
    form.role = idOf(record.role);
    form.requirementsText = toCsv(record.requirements);
    form.preferredSkillsText = toCsv(record.preferredSkills);
    form.expiresAt = dateInput(record.expiresAt);
    form.lastVerifiedAt = dateInput(record.lastVerifiedAt);
  }
  return form;
};

export const makePayload = (section, form) => {
  if (section === 'substreams') {
    // Prefer the text field, but fall back to the existing array so an edit can
    // never wipe stored skills when the text field has not been populated.
    const skillsText = form.skillsText ?? toCsv(form.skills);
    return { ...form, skills: splitCsv(skillsText) };
  }
  if (section === 'roles') {
    const requiredSkills = parseSkillSpecs(form.requiredSkillsText || '');
    const preferredSkills = parseSkillSpecs(form.preferredSkillsText || '', 0.5, 'medium');
    const careerInfo = {
      ...form.careerInfo,
      summary: form.careerInfoSummary || '',
      responsibilities: splitCsv(form.careerInfoResponsibilities || ''),
      workEnvironment: form.careerInfoWorkEnvironment || '',
      outlook: form.careerInfoOutlook || ''
    };
    return { ...form, careerInfo, skills: requiredSkills.map(skill => skill.name), requiredSkills, preferredSkills };
  }
  if (section === 'courses') {
    const paidAmount = form.amount === '' ? null : Number(form.amount);
    const skillsCovered = splitCsv(form.skillsCoveredText ?? toCsv(form.skillsCovered));
    const primarySkill = (form.skill || '').trim();
    return {
      ...form,
      skillsCovered,
      // The Primary Skill field is authoritative. Only fall back to the first
      // covered skill when the primary field is blank, so changing the covered
      // list cannot silently overwrite an explicit primary skill.
      skill: primarySkill || skillsCovered[0] || '',
      amount: form.type === 'Paid' ? paidAmount : 0,
      stream: form.stream || null,
      subDomain: form.subDomain || null,
      role: form.role || null,
      lastVerifiedAt: form.lastVerifiedAt || null
    };
  }
  if (section === 'certifications') {
    return { ...form, amount: form.amount === '' ? null : Number(form.amount), lastVerifiedAt: form.lastVerifiedAt || null };
  }
  if (section === 'jobs') {
    return {
      ...form,
      requirements: splitCsv(form.requirementsText || ''),
      preferredSkills: splitCsv(form.preferredSkillsText || ''),
      expiresAt: form.expiresAt || null,
      lastVerifiedAt: form.lastVerifiedAt || null
    };
  }
  return form;
};
