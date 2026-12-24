// TypeORM entities with decorators (compiled by esbuild at install time).
// Note: we give every @Column an explicit type ('text', 'integer', 'boolean')
// because esbuild does not emit decorator metadata. In a real NestJS app
// with tsc + emitDecoratorMetadata, `@Column() name: string` is enough.
import 'reflect-metadata';
import typeorm from 'typeorm';
const { Entity, PrimaryGeneratedColumn, Column, OneToOne, OneToMany, ManyToOne, ManyToMany, JoinColumn, JoinTable } = typeorm;

@Entity('users')
export class User {
  @PrimaryGeneratedColumn() id!: number;
  @Column('text', { unique: true }) email!: string;
  @Column('text') name!: string;
  @Column('text', { default: 'USER' }) role!: string;
  @Column('text') city!: string;
  @Column('integer', { default: 0 }) balance!: number;
  @Column('text', { name: 'created_at', insert: false, update: false, select: true }) createdAt!: string;
  @OneToOne(() => Profile, (p: Profile) => p.user) profile!: Profile;
  @OneToMany(() => Post, (p: Post) => p.author) posts!: Post[];
  @OneToMany(() => Comment, (c: Comment) => c.author) comments!: Comment[];
}

@Entity('profiles')
export class Profile {
  @PrimaryGeneratedColumn() id!: number;
  @Column('text') bio!: string;
  @Column('integer', { name: 'user_id' }) userId!: number;
  @OneToOne(() => User, (u: User) => u.profile, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;
}

@Entity('posts')
export class Post {
  @PrimaryGeneratedColumn() id!: number;
  @Column('text') title!: string;
  @Column('text', { default: '' }) content!: string;
  @Column('boolean', { default: false }) published!: boolean;
  @Column('integer', { default: 0 }) views!: number;
  @Column('integer', { name: 'author_id' }) authorId!: number;
  @Column('text', { name: 'created_at', insert: false, update: false }) createdAt!: string;
  @ManyToOne(() => User, (u: User) => u.posts, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'author_id' })
  author!: User;
  @ManyToMany(() => Tag, (t: Tag) => t.posts)
  @JoinTable({
    name: 'post_tags',
    joinColumn: { name: 'post_id', referencedColumnName: 'id' },
    inverseJoinColumn: { name: 'tag_id', referencedColumnName: 'id' },
  })
  tags!: Tag[];
  @OneToMany(() => Comment, (c: Comment) => c.post) comments!: Comment[];
}

@Entity('tags')
export class Tag {
  @PrimaryGeneratedColumn() id!: number;
  @Column('text', { unique: true }) name!: string;
  @ManyToMany(() => Post, (p: Post) => p.tags) posts!: Post[];
}

@Entity('comments')
export class Comment {
  @PrimaryGeneratedColumn() id!: number;
  @Column('text') text!: string;
  @Column('integer', { name: 'post_id' }) postId!: number;
  @Column('integer', { name: 'author_id' }) authorId!: number;
  @Column('text', { name: 'created_at', insert: false, update: false }) createdAt!: string;
  @ManyToOne(() => Post, (p: Post) => p.comments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post!: Post;
  @ManyToOne(() => User, (u: User) => u.comments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'author_id' })
  author!: User;
}
