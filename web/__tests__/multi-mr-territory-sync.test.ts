import { mergeEmployeeTerritories, territoryMembershipFilter } from "@/lib/team-scope";
import { UserProvisioningAgentsService } from "@/services/user-provisioning-agents.service";

describe("Multi-MR territory sharing & sync", () => {
  it("merges legacy primary and M:N shared territories without duplicates", () => {
    const merged = mergeEmployeeTerritories({
      territories: [
        { id: "t-1", name: "Talab Katta & Saidabad" },
        { id: "t-2", name: "Pisalbanda & Barkas" },
      ],
      assignedTerritories: [
        { id: "t-2", name: "Pisalbanda & Barkas" },
        { id: "t-3", name: "Santosh Nagar & IS Sadan" },
      ],
    });

    expect(merged.map((t) => t.id)).toEqual(["t-1", "t-2", "t-3"]);
    expect(mergeEmployeeTerritories(null)).toEqual([]);
    expect(mergeEmployeeTerritories({})).toEqual([]);
  });

  it("builds a territory membership filter covering both relations", () => {
    expect(territoryMembershipFilter(["t-1", "t-2"])).toEqual({
      OR: [
        { territories: { some: { id: { in: ["t-1", "t-2"] } } } },
        { assignedTerritories: { some: { id: { in: ["t-1", "t-2"] } } } },
      ],
    });
  });

  it("alignEmployeeTerritories shares via M:N without stealing another MR's primary FK", async () => {
    const tx = {
      territory: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "t-old",
            employeeId: "emp-2",
            employees: [{ id: "emp-2" }, { id: "emp-1" }],
          },
        ]),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      employee: {
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const result = await UserProvisioningAgentsService.alignEmployeeTerritories(
      "emp-2",
      ["t-shared", "t-shared", "t-vacant"],
      tx as any
    );

    expect(result).toEqual({ assignedCount: 2, unassignedCount: 1 });

    // M:N synced atomically with deduplicated IDs
    expect(tx.employee.update).toHaveBeenCalledWith({
      where: { id: "emp-2" },
      data: {
        assignedTerritories: {
          set: [{ id: "t-shared" }, { id: "t-vacant" }],
        },
      },
    });

    // Removed primary territory promoted co-assigned emp-1 instead of becoming orphaned
    expect(tx.territory.update).toHaveBeenCalledWith({
      where: { id: "t-old" },
      data: { employeeId: "emp-1" },
    });

    // Primary FK only claimed where currently null — never overwrites another MR
    expect(tx.territory.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["t-shared", "t-vacant"] },
        employeeId: null,
      },
      data: {
        employeeId: "emp-2",
      },
    });
  });

  it("alignEmployeeTerritories sets primary FK to null when no co-assigned MR remains", async () => {
    const tx = {
      territory: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "t-only",
            employeeId: "emp-1",
            employees: [{ id: "emp-1" }],
          },
        ]),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      employee: {
        update: jest.fn().mockResolvedValue({}),
      },
    };

    const result = await UserProvisioningAgentsService.alignEmployeeTerritories(
      "emp-1",
      [],
      tx as any
    );

    expect(result).toEqual({ assignedCount: 0, unassignedCount: 1 });
    expect(tx.territory.update).toHaveBeenCalledWith({
      where: { id: "t-only" },
      data: { employeeId: null },
    });
    expect(tx.territory.updateMany).not.toHaveBeenCalled();
  });
});
