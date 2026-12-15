const skillAliases = {
    javascript: ['js', 'java script', 'ecmascript'],
    python: ['py', 'python programming'],
    react: ['react.js', 'reactjs'],
    'node.js': ['nodejs'],
    html: ['html5', 'hypertext markup language'],
    css: ['css3', 'cascading style sheets']
};
const { normalizeJob } = require('../utils/dataContracts');

const normalizeSkill = value => {
    const skill = typeof value === 'string' ? value : value?.skill;
    return typeof skill === 'string' ? skill.trim().toLowerCase().replace(/\s+/g, ' ') : '';
};

const canonicalSkill = value => {
    const normalized = normalizeSkill(value);
    for (const [canonical, aliases] of Object.entries(skillAliases)) {
        if (normalized === canonical || aliases.includes(normalized)) return canonical;
    }
    return normalized;
};

class JobMatchingService {
    calculateMatchScore(userSkills, jobRequirements) {
        const userSkillSet = new Set((Array.isArray(userSkills) ? userSkills : [])
            .map(canonicalSkill)
            .filter(Boolean));
        const requirementsBySkill = new Map();

        for (const requirement of Array.isArray(jobRequirements) ? jobRequirements : []) {
            const label = normalizeSkill(requirement);
            const canonical = canonicalSkill(requirement);
            if (label && canonical && !requirementsBySkill.has(canonical)) {
                requirementsBySkill.set(canonical, label);
            }
        }

        const requirements = [...requirementsBySkill.entries()];
        const matchingSkills = requirements
            .filter(([canonical]) => userSkillSet.has(canonical))
            .map(([, label]) => label);
        const missingSkills = requirements
            .filter(([canonical]) => !userSkillSet.has(canonical))
            .map(([, label]) => label);
        const totalRequirements = requirements.length;

        return {
            score: totalRequirements > 0
                ? Math.round((matchingSkills.length / totalRequirements) * 100)
                : null,
            isScorable: totalRequirements > 0,
            matchingSkills,
            missingSkills,
            totalRequirements,
            matchedCount: matchingSkills.length
        };
    }

    isSkillMatch(userSkill, jobSkill) {
        const normalizedUserSkill = canonicalSkill(userSkill);
        return Boolean(normalizedUserSkill) && normalizedUserSkill === canonicalSkill(jobSkill);
    }

    getJobRecommendations(userSkills, jobs) {
        return jobs.map(job => {
            const match = this.calculateMatchScore(userSkills, job.requirements);
            const jobData = normalizeJob(job);
            return {
                ...jobData,
                match
            };
        }).sort((left, right) => {
            if (left.match.score === null) return right.match.score === null ? 0 : 1;
            if (right.match.score === null) return -1;
            return right.match.score - left.match.score;
        });
    }

    getSkillImprovementSuggestions(userSkills, targetJobs) {
        const skillFrequency = {};
        for (const job of targetJobs) {
            const match = this.calculateMatchScore(userSkills, job.requirements);
            for (const skill of match.missingSkills) {
                skillFrequency[skill] = (skillFrequency[skill] || 0) + 1;
            }
        }

        const missingSkills = Object.keys(skillFrequency)
            .sort((left, right) => skillFrequency[right] - skillFrequency[left]);

        return { missingSkills, skillFrequency, totalJobs: targetJobs.length };
    }
}

module.exports = new JobMatchingService();