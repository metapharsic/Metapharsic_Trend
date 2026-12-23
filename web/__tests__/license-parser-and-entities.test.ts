const { parseLicenseText } = require("../services/workers/license-worker");

describe("license-worker entity name extraction", () => {
  it("strips Firm Name: label cleanly and avoids polluting entityName", () => {
    const sample = `GOVERNMENT OF TELANGANA
FORM 20 & 21
Licence No: TS/HYD/2024/9912
Firm Name: M/s Apollo Pharmacy Yakutpura
Proprietor: Mohammed Zubair, D.Pharm
Premises: Shop 4, Station Road, Yakutpura, Hyderabad 500023
GSTIN: 36AABCA1234F1Z5
Contact: 9849012345
Valid Up to: 31/12/2029`;

    const res = parseLicenseText(sample, "CHEMIST");
    expect(res.entityName).not.toMatch(/^Firm Name:/i);
    expect(res.entityName).toBe("M/s Apollo Pharmacy Yakutpura");
    expect(res.licenseNo).toBe("TS/HYD/2024/9912");
    expect(res.gstNo).toBe("36AABCA1234F1Z5");
    expect(res.contactPerson).toContain("Mohammed Zubair");
  });

  it("extracts full M/s legal entity name for wholesale & retail medical stores", () => {
    const sample = `GOVERNMENT OF TELANGANA
FORM 20 & 21 & 20B & 21B
Licence No: TS/HYD/2017-30000
Firm Name: M/s TAJ MEDICAL AND GENERAL STORES WHOLESALE AND RETAIL
Address: D.NO.18-7-425/432/2/1, Road No.11, Bhavani Nagar, Talab Katta, Hyderabad
Contact: 9885829202`;

    const res = parseLicenseText(sample, "CHEMIST");
    expect(res.entityName).toBe("M/s TAJ MEDICAL AND GENERAL STORES WHOLESALE AND RETAIL");
    expect(res.licenseNo).toBe("TS/HYD/2017-30000");
    expect(res.licenseType).toBe("WHOLESALE");
    expect(res.phone).toBe("9885829202");
  });
});
