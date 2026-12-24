import {
  parseWhatsAppChatText,
  parseGroupMessageEvents,
  matchEmployeeFromSender,
  type ParserCatalog,
} from "../lib/whatsapp-group-parser";

const catalog: ParserCatalog = {
  employees: [
    { id: "emp-mannan", firstName: "Abdul", lastName: "Mannan", phone: "+919985589599", role: "MR", isActive: true },
    { id: "emp-admin", firstName: "System", lastName: "Admin", phone: "+919985589599", role: "ADMIN", isActive: true },
    { id: "emp-malik", firstName: "Abdul", lastName: "Malik", phone: "+919876543223", role: "MR", isActive: true },
    { id: "emp-krishna", firstName: "Krishna", lastName: "Murthy", phone: "+919848220254", role: "MR", isActive: true },
    { id: "emp-inactive", firstName: "Old", lastName: "Rep", phone: "9985589599", role: "MR", isActive: false },
  ],
  products: [
    { id: "prod-met-p", name: "Metace-P", sku: "MET-P-100" },
    { id: "prod-met-sp", name: "Metace-SP", sku: "MET-SP-100" },
    { id: "prod-met-cef", name: "Metacef-200", sku: "MET-CEF-200" },
    { id: "prod-met-col", name: "Metacol-650", sku: "MET-COL-650" },
    { id: "prod-pan", name: "Pantometa-DSR", sku: "PAN-DSR-100" },
  ],
  chemists: [
    { id: "chem-hp", name: "M/s HEALTH POINT MEDICAL AND GENERAL STORES", billingName: "Mohammed Anas" },
    { id: "chem-taj", name: "M/s TAJ MEDICAL AND GENERAL STORES WHOLESALE AND RETAIL" },
  ],
  doctors: [{ id: "doc-syed", fullName: "Dr Syed Mujeeb uddin" }],
};

describe("whatsapp-group-parser", () => {
  it("disambiguates shared phone numbers to active MR (never System Admin)", () => {
    const match = matchEmployeeFromSender("+91 99855 89599", null, catalog.employees);
    expect(match.employeeId).toBe("emp-mannan");
  });

  it("parses Android 12h (narrow space) and iOS bracket WhatsApp exports", () => {
    const sample = [
      "24/12/26, 10:15 am - Messages and calls are end-to-end encrypted.",
      "24/12/26, 6:15\u202fpm - Abdul Mannan: Placed 5 boxes Metace-P at Health Point",
      "[24/12/26, 18:22:10] Krishna Murthy: Given sample 2 meta sp to Dr Syed",
      "24/12/26, 6:30 pm - +91 98482 20254: Cash collected ₹2,500 from Taj Medical",
    ].join("\n");

    const messages = parseWhatsAppChatText(sample);
    expect(messages).toHaveLength(3);
    expect(messages[0].senderName).toBe("Abdul Mannan");
    expect(messages[1].senderName).toBe("Krishna Murthy");
    expect(messages[2].senderPhone).toBe("9848220254");
  });

  it("extracts BOXES_PLACED, PRODUCT_PLACED (meta*), SAMPLE_GIVEN, and CASH_COLLECTED", () => {
    const combined = parseGroupMessageEvents(
      {
        messageId: "wamid-101",
        senderPhone: "+919985589599",
        senderName: "Abdul Mannan",
        text: "Given sample 2 meta sp at Health Point; placed 5 boxes Metace-P; placed metacef 3; cash collected Rs. 2,500/-",
        timestamp: new Date("2026-12-24T12:00:00Z"),
      },
      catalog
    );

    expect(combined.map((e) => e.eventType)).toEqual([
      "SAMPLE_GIVEN",
      "BOXES_PLACED",
      "PRODUCT_PLACED",
      "CASH_COLLECTED",
    ]);

    expect(combined[0]).toMatchObject({ employeeId: "emp-mannan", productId: "prod-met-sp", quantity: 2, chemistId: "chem-hp" });
    expect(combined[1]).toMatchObject({ employeeId: "emp-mannan", productId: "prod-met-p", quantity: 5, chemistId: "chem-hp" });
    expect(combined[2]).toMatchObject({ employeeId: "emp-mannan", productId: "prod-met-cef", quantity: 3, chemistId: "chem-hp" });
    expect(combined[3]).toMatchObject({ employeeId: "emp-mannan", amount: 2500, chemistId: "chem-hp" });
  });

  it("produces deterministic dedupeKey for duplicate messages", () => {
    const msg = {
      messageId: "wamid-dup-1",
      senderPhone: "9985589599",
      text: "Placed 4 boxes",
      timestamp: new Date("2026-12-24T12:00:00Z"),
    };
    const a = parseGroupMessageEvents(msg, catalog);
    const b = parseGroupMessageEvents(msg, catalog);
    expect(a[0].dedupeKey).toBe(b[0].dedupeKey);
  });

  it("ignores non-field chatter without creating bogus events", () => {
    const events = parseGroupMessageEvents(
      {
        messageId: "wamid-chat",
        senderName: "Abdul Mannan",
        text: "Good morning team, heading to field now",
        timestamp: new Date("2026-12-24T04:00:00Z"),
      },
      catalog
    );
    expect(events).toHaveLength(0);
  });
});
