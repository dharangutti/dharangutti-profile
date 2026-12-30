import { calculate, verify } from "./engine.js";

let study, model;
self.onmessage = async ({ data }) => {
  try {
    if (data.study) {
      study = data.study;
      model = await import(`../models/${study.id}.js`);
      verify(study, model);
    }
    self.postMessage({ result: calculate(study, model, data.inputs) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
