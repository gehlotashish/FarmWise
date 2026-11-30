import { request } from './api';

// Get all expense templates
export const getAllExpenseTemplates = async () => {
  const response = await request('/api/expense-templates/');
  return response.data || {};
};

// Get expense template by crop name
export const getExpenseTemplateByCrop = async (cropName) => {
  const response = await request(`/api/expense-templates/${encodeURIComponent(cropName)}`);
  return response.data || [];
};

// Calculate profit plan
export const calculateProfitPlan = async (cropName, area, yieldPerAcre, pricePerQuintal, customExpenses) => {
  const response = await request('/api/expense-templates/calculate-profit', {
    method: 'POST',
    body: JSON.stringify({ cropName, area, yieldPerAcre, pricePerQuintal, expenses: customExpenses })
  });
  return response.data || null;
};
