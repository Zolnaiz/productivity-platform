/**
 * Set-up by organisation type (PLAN_V2 M11): what an office, a restaurant, a factory or a shop usually starts with -
 * branches, departments, a skills catalogue and positions with the skills they need - so a new organisation is not
 * an empty page. A template only ever adds what is missing: applying it again, or after changes, never renames,
 * moves or removes anything already there (PLAN_V2 M11 "загварыг өөрчлөхөд аль хэдийн үүссэн өгөгдөл өөрчлөгдөхгүй").
 *
 * Words come in Mongolian and English; the organisation's language picks. Pure; OrgSetupService applies the plan;
 * org-templates.spec.ts states it.
 */
import { SkillGroup } from './skills';

export type OrgType = 'office' | 'restaurant' | 'factory' | 'retail';
export const ORG_TYPES: OrgType[] = ['office', 'restaurant', 'factory', 'retail'];
export type Language = 'mn' | 'en';

type Words = { mn: string; en: string };

interface Template {
  /** Branch names are numbered: "Салбар 1", "Branch 2" … */
  branch: Words;
  departments: Words[];
  skills: Array<{ name: Words; group: SkillGroup }>;
  positions: Array<{ title: Words; family: Words; requirements: Array<{ skill: number; level: number }> }>;
}

const w = (mn: string, en: string): Words => ({ mn, en });

/** Skills every type shares: index 0 safety, 1 teamwork, 2 leading people, 3 planning. */
const common: Template['skills'] = [
  { name: w('Аюулгүй ажиллагаа', 'Safety'), group: 'A' },
  { name: w('Багаар ажиллах', 'Teamwork'), group: 'A' },
  { name: w('Хүмүүсийг удирдах', 'Leading people'), group: 'C' },
  { name: w('Төлөвлөлт', 'Planning'), group: 'D' },
];

export const TEMPLATES: Record<OrgType, Template> = {
  office: {
    branch: w('Оффис', 'Office'),
    departments: [w('Удирдлага', 'Management'), w('Санхүү', 'Finance'), w('Хүний нөөц', 'Human resources'), w('Мэдээллийн технологи', 'IT'), w('Маркетинг', 'Marketing')],
    skills: [...common, { name: w('Excel', 'Excel'), group: 'B' }, { name: w('Төслийн удирдлага', 'Project management'), group: 'B' }, { name: w('Харилцаа', 'Communication'), group: 'A' }],
    positions: [
      { title: w('Мэргэжилтэн', 'Specialist'), family: w('Оффис', 'Office'), requirements: [{ skill: 4, level: 3 }, { skill: 6, level: 3 }] },
      { title: w('Ахлах мэргэжилтэн', 'Senior specialist'), family: w('Оффис', 'Office'), requirements: [{ skill: 4, level: 4 }, { skill: 5, level: 3 }, { skill: 2, level: 2 }] },
      { title: w('Хэлтсийн дарга', 'Head of department'), family: w('Удирдлага', 'Management'), requirements: [{ skill: 2, level: 4 }, { skill: 3, level: 4 }] },
    ],
  },
  restaurant: {
    branch: w('Салбар', 'Branch'),
    departments: [w('Гал тогоо', 'Kitchen'), w('Заал', 'Floor'), w('Агуулах', 'Storeroom'), w('Удирдлага', 'Management')],
    skills: [...common, { name: w('Хоол бэлтгэх', 'Cooking'), group: 'B' }, { name: w('Хүнсний аюулгүй байдал', 'Food safety'), group: 'B' }, { name: w('Үйлчилгээ', 'Service'), group: 'B' }],
    positions: [
      { title: w('Тогооч', 'Cook'), family: w('Гал тогоо', 'Kitchen'), requirements: [{ skill: 4, level: 3 }, { skill: 5, level: 3 }] },
      { title: w('Ахлах тогооч', 'Head cook'), family: w('Гал тогоо', 'Kitchen'), requirements: [{ skill: 4, level: 4 }, { skill: 5, level: 4 }, { skill: 2, level: 3 }] },
      { title: w('Зөөгч', 'Waiter'), family: w('Заал', 'Floor'), requirements: [{ skill: 6, level: 3 }, { skill: 1, level: 3 }] },
    ],
  },
  factory: {
    branch: w('Үйлдвэр', 'Plant'),
    departments: [w('Үйлдвэрлэл', 'Production'), w('Чанар', 'Quality'), w('Засвар үйлчилгээ', 'Maintenance'), w('Агуулах', 'Warehouse'), w('ХАБЭА', 'Health and safety')],
    skills: [...common, { name: w('Тоног төхөөрөмж ажиллуулах', 'Machine operation'), group: 'B' }, { name: w('Чанарын хяналт', 'Quality control'), group: 'B' }, { name: w('5S', '5S'), group: 'B' }],
    positions: [
      { title: w('Оператор', 'Operator'), family: w('Үйлдвэрлэл', 'Production'), requirements: [{ skill: 4, level: 3 }, { skill: 0, level: 3 }, { skill: 6, level: 2 }] },
      { title: w('Шугамын ахлагч', 'Line lead'), family: w('Үйлдвэрлэл', 'Production'), requirements: [{ skill: 4, level: 4 }, { skill: 2, level: 3 }, { skill: 6, level: 3 }] },
      { title: w('Чанарын байцаагч', 'Quality inspector'), family: w('Чанар', 'Quality'), requirements: [{ skill: 5, level: 4 }, { skill: 0, level: 3 }] },
    ],
  },
  retail: {
    branch: w('Дэлгүүр', 'Shop'),
    departments: [w('Худалдаа', 'Sales floor'), w('Агуулах', 'Stockroom'), w('Касс', 'Checkout'), w('Удирдлага', 'Management')],
    skills: [...common, { name: w('Борлуулалт', 'Selling'), group: 'B' }, { name: w('Бараа тооцоо', 'Stock control'), group: 'B' }, { name: w('Касс', 'Till handling'), group: 'B' }],
    positions: [
      { title: w('Худалдагч', 'Sales assistant'), family: w('Худалдаа', 'Sales'), requirements: [{ skill: 4, level: 3 }, { skill: 1, level: 2 }] },
      { title: w('Касс', 'Cashier'), family: w('Худалдаа', 'Sales'), requirements: [{ skill: 6, level: 3 }] },
      { title: w('Дэлгүүрийн эрхлэгч', 'Shop manager'), family: w('Удирдлага', 'Management'), requirements: [{ skill: 2, level: 4 }, { skill: 5, level: 3 }, { skill: 3, level: 3 }] },
    ],
  },
};

/** What applying a template would add, in the organisation's language. */
export interface SetupPlan {
  branches: string[];
  departments: string[];
  skills: Array<{ name: string; group: SkillGroup }>;
  positions: Array<{ position: string; jobFamily: string; requirements: Array<{ name: string; level: number }> }>;
}

/**
 * The plan for a type: `branches` numbered branch buildings (1-20; one is named without a number), the departments
 * chosen (by index into the template's list; all when none chosen), its skills and positions.
 */
export const planFor = (type: OrgType, answers: { branches?: unknown; departments?: unknown }, language: Language): SetupPlan => {
  const template = TEMPLATES[type];
  const say = (words: Words) => words[language];
  const count = Math.min(Math.max(Math.round(Number(answers.branches)) || 1, 1), 20);
  const chosen = Array.isArray(answers.departments)
    ? template.departments.filter((_, index) => (answers.departments as unknown[]).includes(index))
    : template.departments;
  const skills = template.skills.map((skill) => ({ name: say(skill.name), group: skill.group }));
  return {
    branches: count === 1 ? [say(template.branch)] : Array.from({ length: count }, (_, i) => `${say(template.branch)} ${i + 1}`),
    departments: chosen.map(say),
    skills,
    positions: template.positions.map((position) => ({
      position: say(position.title),
      jobFamily: say(position.family),
      requirements: position.requirements.map((need) => ({ name: skills[need.skill].name, level: need.level })),
    })),
  };
};

/** Only what is not there yet, compared without case or surrounding spaces. */
export const missingOnly = (wanted: string[], existing: string[]) => {
  const have = new Set(existing.map((name) => name.trim().toLowerCase()));
  return wanted.filter((name) => !have.has(name.trim().toLowerCase()));
};
