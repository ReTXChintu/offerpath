using Lab;
namespace LabChecks;

public class Checks
{
    static List<Job> Data() =>
    [
        new("A", "c1", "Pune", 100m, ["x", "y"], true),
        new("B", "c2", "Pune", 300m, ["y", "z"], false),
        new("C", "c3", "Delhi", 200m, ["y", "a"], true),
        new("D", "c4", "Delhi", 400m, ["z"], true),
    ];

    [Check("TopSkills: the most common first")]
    public void Top() => Expect.Seq(new[] { "y", "z" }, JobQueries.TopSkills(Data(), 2), "TopSkills(n: 2)");

    [Check("Equal counts are sorted A to Z")]
    public void Ties()
    {
        Expect.Seq(new[] { "y", "z", "a", "x" }, JobQueries.TopSkills(Data(), 10), "TopSkills(n: 10) (a and x both appear once)", "Break ties with ThenBy on the skill name.");
        Expect.Seq(new[] { "C#", "Azure", "React" }, JobQueries.TopSkills(SampleData.Jobs, 3), "TopSkills on the sample data");
    }
}
