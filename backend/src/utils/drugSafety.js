// Medication safety helpers: allergy synonym matching & common geriatric drug-drug interactions.

const GENERIC_ALLERGY_WORDS = new Set([
  'drug', 'drugs', 'allergy', 'allergies', 'medicine', 'medicines', 'food', 'foods', 'none', 'nil',
]);

const ALLERGY_CLASSES = [
  ['penicillin', 'amoxicillin', 'ampicillin', 'augmentin', 'piperacillin', 'cloxacillin'],
  ['sulfa', 'sulfonamide', 'sulfamethoxazole', 'trimethoprim', 'cotrimoxazole', 'bactrim', 'sulfasalazine', 'furosemide'],
  ['nsaid', 'aspirin', 'ibuprofen', 'naproxen', 'diclofenac', 'ketorolac', 'celecoxib'],
  ['statin', 'atorvastatin', 'rosuvastatin', 'simvastatin', 'pravastatin'],
  ['cephalosporin', 'cefixime', 'ceftriaxone', 'cephalexin', 'cefuroxime'],
  ['macrolide', 'azithromycin', 'erythromycin', 'clarithromycin'],
  ['paracetamol', 'acetaminophen', 'crocin', 'dolo'],
  ['ace', 'enalapril', 'lisinopril', 'ramipril', 'perindopril'],
  ['arb', 'losartan', 'telmisartan', 'valsartan', 'olmesartan'],
  ['betablocker', 'atenolol', 'metoprolol', 'propranolol', 'bisoprolol', 'carvedilol'],
];

// Curated high-signal geriatric interaction pairs: [groupA_keywords, groupB_keywords, severity, reason]
const INTERACTION_RULES = [
  [
    ['aspirin', 'ibuprofen', 'naproxen', 'diclofenac', 'ketorolac'],
    ['warfarin', 'clopidogrel', 'apixaban', 'rivaroxaban', 'heparin'],
    'high',
    'Increased risk of GI or systemic bleeding when combining antiplatelets/NSAIDs with anticoagulants.',
  ],
  [
    ['aspirin'],
    ['ibuprofen', 'naproxen', 'diclofenac'],
    'medium',
    'Combining Aspirin with another NSAID raises gastric ulcer/bleeding risk and may blunt cardioprotection.',
  ],
  [
    ['losartan', 'telmisartan', 'valsartan', 'enalapril', 'lisinopril', 'ramipril'],
    ['spironolactone', 'potassium', 'eplerenone'],
    'high',
    'Risk of hyperkalemia (elevated serum potassium) when combining ACEi/ARB with potassium-sparing agents.',
  ],
  [
    ['losartan', 'telmisartan', 'valsartan', 'enalapril', 'lisinopril', 'ramipril'],
    ['ibuprofen', 'naproxen', 'diclofenac', 'ketorolac'],
    'medium',
    'NSAIDs can reduce antihypertensive efficacy and increase risk of acute kidney injury in older adults.',
  ],
  [
    ['omeprazole', 'esomeprazole'],
    ['clopidogrel'],
    'medium',
    'Omeprazole may reduce antiplatelet activation of Clopidogrel; consider Pantoprazole instead.',
  ],
  [
    ['amlodipine'],
    ['simvastatin'],
    'medium',
    'Amlodipine increases Simvastatin exposure (myopathy risk); keep Simvastatin <= 20 mg or use Atorvastatin.',
  ],
  [
    ['metformin'],
    ['furosemide', 'cimetidine'],
    'low',
    'Monitor renal function and blood glucose; co-administration can alter Metformin levels.',
  ],
  [
    ['amlodipine', 'nifedipine'],
    ['losartan', 'enalapril', 'lisinopril', 'atenolol', 'metoprolol'],
    'low',
    'Additive blood-pressure lowering effect; monitor resident for orthostatic hypotension or dizziness.',
  ],
];

function findAllergyMatches(allergies, medicineName) {
  if (!allergies || !medicineName) return [];
  const name = medicineName.toLowerCase();
  const words = allergies
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !GENERIC_ALLERGY_WORDS.has(w));
  const matched = new Set();

  for (const w of words) {
    if (name.includes(w)) matched.add(w);
    for (const group of ALLERGY_CLASSES) {
      if (group.some((term) => term.includes(w) || w.includes(term))) {
        for (const synonym of group) {
          if (name.includes(synonym)) matched.add(`${w} (${synonym})`);
        }
      }
    }
  }
  return [...matched];
}

function matchesAnyKeyword(nameLower, keywords) {
  return keywords.some((kw) => nameLower.includes(kw));
}

function findDrugInteractions(newMedicineName, activeMedicineNames) {
  if (!newMedicineName || !Array.isArray(activeMedicineNames) || activeMedicineNames.length === 0) {
    return [];
  }
  const newLower = newMedicineName.toLowerCase();
  const interactions = [];
  const seen = new Set();

  for (const existingName of activeMedicineNames) {
    const existingLower = String(existingName || '').toLowerCase();
    if (!existingLower || existingLower === newLower) continue;

    for (const [groupA, groupB, severity, reason] of INTERACTION_RULES) {
      const aToB = matchesAnyKeyword(newLower, groupA) && matchesAnyKeyword(existingLower, groupB);
      const bToA = matchesAnyKeyword(newLower, groupB) && matchesAnyKeyword(existingLower, groupA);
      if (aToB || bToA) {
        const key = `${existingName}::${reason}`;
        if (!seen.has(key)) {
          seen.add(key);
          interactions.push({
            other_medicine: existingName,
            severity,
            reason,
          });
        }
      }
    }
  }

  return interactions;
}

module.exports = { findAllergyMatches, findDrugInteractions };
