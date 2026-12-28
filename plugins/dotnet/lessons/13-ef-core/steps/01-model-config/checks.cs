using Lab;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
namespace LabChecks;

public class Checks
{
    static (JobsDb db, SqliteConnection conn) NewDb()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        conn.Open();
        var db = new JobsDb(new DbContextOptionsBuilder<JobsDb>().UseSqlite(conn).Options);
        db.Database.EnsureCreated();
        return (db, conn);
    }

    static IEntityType Entity<T>(JobsDb db) => db.Model.FindEntityType(typeof(T)) ?? throw new CheckFailed($"{typeof(T).Name} is not in the model.");

    [Check("Company.Name: required, max 100, unique")]
    public void CompanyName()
    {
        var (db, conn) = NewDb();
        using (conn) using (db)
        {
            var p = Entity<Company>(db).FindProperty("Name")!;
            Expect.Equal(false, p.IsNullable, "Company.Name is required (IsRequired)");
            Expect.Equal<int?>(100, p.GetMaxLength(), "Company.Name max length");
            Expect.True(Entity<Company>(db).GetIndexes().Any(i => i.IsUnique && i.Properties.Any(x => x.Name == "Name")), "Add a unique index on Company.Name.");
            db.Companies.Add(new Company { Name = "Acme" });
            db.SaveChanges();
            db.Companies.Add(new Company { Name = "Acme" });
            Expect.Throws<DbUpdateException>(() => db.SaveChanges(), "Saving a second company called Acme (the unique index must stop it)");
        }
    }

    [Check("Job.Title: required, max 200; Job.Salary: precision 18, scale 2")]
    public void JobProps()
    {
        var (db, conn) = NewDb();
        using (conn) using (db)
        {
            var title = Entity<Job>(db).FindProperty("Title")!;
            Expect.Equal(false, title.IsNullable, "Job.Title is required");
            Expect.Equal<int?>(200, title.GetMaxLength(), "Job.Title max length");
            var salary = Entity<Job>(db).FindProperty("Salary")!;
            Expect.Equal<int?>(18, salary.GetPrecision(), "Job.Salary precision");
            Expect.Equal<int?>(2, salary.GetScale(), "Job.Salary scale");
        }
    }

    [Check("Deleting a company deletes its jobs (cascade)")]
    public void Cascade()
    {
        var (db, conn) = NewDb();
        using (conn) using (db)
        {
            var fk = Entity<Job>(db).GetForeignKeys().FirstOrDefault(f => f.PrincipalEntityType.ClrType == typeof(Company));
            Expect.True(fk != null, "Job needs a relationship to Company.");
            Expect.Equal(DeleteBehavior.Cascade, fk!.DeleteBehavior, "delete behaviour of Job → Company");
            var acme = new Company { Name = "Acme", Jobs = { new Job { Title = "Dev", Salary = 10 }, new Job { Title = "QA", Salary = 5 } } };
            db.Companies.Add(acme);
            db.SaveChanges();
            db.ChangeTracker.Clear();
            db.Database.ExecuteSqlRaw("PRAGMA foreign_keys = ON;");
            db.Companies.Remove(db.Companies.Single());
            db.SaveChanges();
            Expect.Equal(0, db.Jobs.Count(), "jobs left after deleting their company");
        }
    }

    [Check("Skills: a DbSet, many-to-many with jobs, unique required name (max 50)")]
    public void Skills()
    {
        var (db, conn) = NewDb();
        using (conn) using (db)
        {
            Expect.True(typeof(JobsDb).GetProperty("Skills") != null, "Add a Skills property to JobsDb: public DbSet<Skill> Skills => Set<Skill>();");
            var name = Entity<Skill>(db).FindProperty("Name")!;
            Expect.Equal(false, name.IsNullable, "Skill.Name is required");
            Expect.Equal<int?>(50, name.GetMaxLength(), "Skill.Name max length");
            Expect.True(Entity<Skill>(db).GetIndexes().Any(i => i.IsUnique && i.Properties.Any(x => x.Name == "Name")), "Add a unique index on Skill.Name.");
            var csharp = new Skill { Name = "C#" };
            var react = new Skill { Name = "React" };
            db.Companies.Add(new Company
            {
                Name = "Initech",
                Jobs =
                {
                    new Job { Title = "Full Stack", Salary = 1, Skills = { csharp, react } },
                    new Job { Title = "Backend", Salary = 1, Skills = { csharp } },
                },
            });
            db.SaveChanges();
            db.ChangeTracker.Clear();
            var skill = db.Set<Skill>().Include(s => s.Jobs).Single(s => s.Name == "C#");
            Expect.Equal(2, skill.Jobs.Count, "jobs that need C# (read back from the database)");
        }
    }
}
