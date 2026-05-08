import { ValidationAcceptor } from "langium";
import { ConstraintValidator } from "../language/evoal-dsls-validator.js";
import { Instance } from "../language/generated/ast.js";

export class LowerBoundaryValidator extends ConstraintValidator {
    static readonly FQN : string = "de.evoal.core.constraints.LowerBoundary";

    public override init(config : Instance) : void {

    }

    public override validate(instance: Instance, accept: ValidationAcceptor): void {

        throw new Error("Method not implemented.");
    }
}
