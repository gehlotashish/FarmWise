import test from "node:test";
import assert from "node:assert/strict";
import { computeMaxAllowedStep, resolveResumeStep } from "./onboardingState.js";

test("computeMaxAllowedStep gates progression through mandatory onboarding steps", () => {
  assert.equal(computeMaxAllowedStep({}, [], []), 2);

  const step3Farmer = { name: "Ashish", mobile: "9876543210" };
  assert.equal(computeMaxAllowedStep(step3Farmer, [], []), 3);

  const step4Farmer = { ...step3Farmer, state: "मध्य प्रदेश", district: "इंदौर", village: "राऊ" };
  assert.equal(computeMaxAllowedStep(step4Farmer, [], []), 4);

  const step5Farmer = { ...step4Farmer, landArea: 5, numberOfFields: 1 };
  assert.equal(computeMaxAllowedStep(step5Farmer, [{ _id: "f1" }], []), 5);

  // If user selected empty field, Steps 6 & 7 are skipped -> Step 8 Review
  const noCropFarmer = { ...step5Farmer, hasCurrentCrop: false };
  assert.equal(computeMaxAllowedStep(noCropFarmer, [{ _id: "f1" }], []), 8);

  // If user selected crop planted, Step 6 -> Step 7 -> Step 8
  const yesCropFarmer = { ...step5Farmer, hasCurrentCrop: true };
  assert.equal(computeMaxAllowedStep(yesCropFarmer, [{ _id: "f1" }], []), 6);

  const selectedCropFarmer = { ...yesCropFarmer, currentCrop: "लहसुन" };
  assert.equal(computeMaxAllowedStep(selectedCropFarmer, [{ _id: "f1" }], []), 7);
  assert.equal(computeMaxAllowedStep(selectedCropFarmer, [{ _id: "f1" }], [{ _id: "c1" }]), 8);
});

test("resolveResumeStep preserves saved step on refresh/re-login and protects completed users", () => {
  const farmer = {
    name: "Ashish",
    mobile: "9876543210",
    state: "मध्य प्रदेश",
    district: "इंदौर",
    village: "राऊ",
    landArea: 4,
    numberOfFields: 1,
    hasCurrentCrop: false,
    onboardingStep: 5,
    profileCompleted: false,
  };
  assert.equal(resolveResumeStep(farmer, [{ _id: "f1" }], []), 5);

  // Skipping ahead manually via saved step beyond maxAllowed is clamped
  assert.equal(
    resolveResumeStep({ name: "Ashish", mobile: "9876543210", onboardingStep: 8 }, [], []),
    3
  );

  // Completed user goes to Step 9 / Dashboard
  assert.equal(resolveResumeStep({ ...farmer, profileCompleted: true }, [{ _id: "f1" }], []), 9);
});
